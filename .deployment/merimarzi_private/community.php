<?php
declare(strict_types=1);

// Called by api.php after the common origin, configuration and method checks.
function readerId(array $config): string {
    $key = $_COOKIE['mm_reader'] ?? '';
    if (!is_string($key) || !preg_match('/^[a-f0-9]{64}$/D', $key)) {
        $key = bin2hex(random_bytes(32));
        setcookie('mm_reader', $key, ['path'=>'/','secure'=>(bool)$config['cookie_secure'],
            'httponly'=>true,'samesite'=>'Lax','expires'=>time()+31536000]);
    }
    return hash('sha256', $key, true);
}

function rateCheck(PDO $db, string $scope, string $key, int $seconds, int $limit): void {
    $result = mm_call_one($db,'sp_site_rate',[hash('sha256',$scope . ':' . $key,true),$seconds],
        [PDO::PARAM_LOB,PDO::PARAM_INT]);
    if (!$result || $result['hits']>$limit) {
        header('Retry-After: '.$seconds);
        respond(429,['error'=>'Thoda ruk kar phir try karein.']);
    }
}

function saveArt(PDO $db): never {
    $file = $_FILES['image'] ?? [];
    $alt = is_string($_POST['alt'] ?? null) ? trim($_POST['alt']) : '';
    $caption = is_string($_POST['caption'] ?? null) ? trim($_POST['caption']) : '';
    if (!$alt || mb_strlen($alt)>255 || mb_strlen($caption)>500) respond(422,['error'=>'Add a short image description and check the caption length.']);
    if (($file['error'] ?? -1)!==UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name']) || $file['size']>4000000)
        respond(413,['error'=>'Choose a JPG, PNG or WebP up to 4 MB.']);
    $src = $file['tmp_name'];
    $info = @getimagesize($src);
    if (!$info || !in_array($info[2],[IMAGETYPE_JPEG,IMAGETYPE_PNG,IMAGETYPE_WEBP],true)
        || max($info[0],$info[1])>5000 || $info[0]*$info[1]>12000000)
        respond(422,['error'=>'Use a valid JPG, PNG or WebP up to 12 megapixels and 5000px per side.']);
    if (!function_exists('imagewebp') || !function_exists('imagecreatefromstring')) respond(503,['error'=>'WebP conversion is unavailable on this server.']);
    $image = @imagecreatefromstring(file_get_contents($src));
    if (!$image) respond(422,['error'=>'This illustration could not be decoded.']);
    if (!imageistruecolor($image)) imagepalettetotruecolor($image);
    imagesavealpha($image,true);
    $dir = __DIR__ . '/illustrations';
    if (!is_dir($dir) && !mkdir($dir,0700) && !is_dir($dir)) throw new RuntimeException('Storage unavailable');
    $stored = bin2hex(random_bytes(16)).'.webp';
    $path = $dir.'/'.$stored;
    try {
        if (!imagewebp($image,$path,88) || !filesize($path)) throw new RuntimeException('Image encoding failed');
        $row = mm_call_one($db,'sp_site_illustration',[
            hashSession($_COOKIE['mm_session']), mb_substr(basename($file['name']),0,250),$stored,filesize($path),
            imagesx($image),imagesy($image),hash_file('sha256',$path,true),$alt,$caption
        ],[0=>PDO::PARAM_LOB,3=>PDO::PARAM_INT,4=>PDO::PARAM_INT,5=>PDO::PARAM_INT,6=>PDO::PARAM_LOB]);
    } catch (Throwable $e) {
        if (is_file($path)) unlink($path);
        throw $e;
    }
    respond(201,['media'=>['id'=>$row['id'],'image'=>'/api/art/'.$stored,'imageAlt'=>$alt,'imageCaption'=>$caption]]);
}

function community(PDO $db,array $config,string $method,string $path): void {
    if ($method==='GET' && preg_match('~^/api/art/([a-f0-9]{32}\.webp)$~D',$path,$m)) {
        $file=__DIR__.'/illustrations/'.$m[1];
        if (!is_file($file)) respond(404,['error'=>'Image unavailable.']);
        header('Content-Type: image/webp');
        header('Cache-Control: public, max-age=604800, immutable');
        header('Content-Length: '.filesize($file));
        readfile($file);
        exit;
    }
    if ($method==='GET' && $path==='/api/community') {
        respond(200,['totals'=>mm_call($db,'sp_site_totals',[readerId($config),null],[PDO::PARAM_LOB])]);
    }
    if ($path==='/api/moderation' || ($method==='POST' && $path==='/api/media')) {
        if (!authorized($db)) respond(401,['error'=>'Admin login required.']);
        if ($path==='/api/media') saveArt($db);
        $hash = hashSession($_COOKIE['mm_session']);
        if ($method==='POST') {
            $in=fetchJson();
            if (!is_string($in['id']??null) || !preg_match('/^[1-9]\d{0,19}$/D',$in['id'])
                || !in_array($in['decision']??'', ['approved','blocked'],true)) respond(400,['error'=>'Invalid decision.']);
            mm_call($db,'sp_comments_moderate',[$hash,$in['id'],$in['decision'],'Reviewed in story editor'],[PDO::PARAM_LOB]);
        }
        if (in_array($method,['GET','POST'],true)) respond(200,['pending'=>mm_call($db,'sp_site_queue',[$hash],[PDO::PARAM_LOB])]);
    }
    if (!preg_match('~^/api/community/([^/]+)/(like|comments)$~D',$path,$m)) return;
    $slug=rawurldecode($m[1]);
    $story=mm_is_public_slug($slug) ? mm_read_post_by_slug($db,$slug) : null;
    if (!$story) respond(404,['error'=>'Story unavailable.']);
    $id=$story['id'];
    if ($method==='GET' && $m[2]==='comments') {
        $offset=max(0,min(100000,(int)($_GET['offset']??0)));
        $rows=mm_call($db,'sp_comments_list_public',[$id,31,$offset],[1=>PDO::PARAM_INT,2=>PDO::PARAM_INT]);
        respond(200,['comments'=>array_slice($rows,0,30),'more'=>count($rows)>30 && $offset<100000]);
    }
    if ($method!=='POST') return;
    $input=fetchJson();
    $visitor=readerId($config);
    if ($m[2]==='like') {
        if (!is_bool($input['liked']??null)) respond(400,['error'=>'Choose like or unlike.']);
        rateCheck($db,'heart',$visitor,60,60);
        rateCheck($db,'heart-network',ipKey(),60,500);
        respond(200,['totals'=>mm_call($db,'sp_site_heart',[$visitor,$id,(int)$input['liked']],[0=>PDO::PARAM_LOB,2=>PDO::PARAM_INT])]);
    }
    foreach (['name'=>80,'email'=>254,'body'=>1500] as $field=>$max) {
        $v=$input[$field]??null;
        if (!is_string($v) || !strlen(trim($v)) || mb_strlen(trim($v))>$max)
            respond(422,['error'=>'Please check your name, email and comment.']);
        $input[$field]=trim($v);
    }
    if (mb_strlen($input['name'])<2 || !filter_var($input['email'],FILTER_VALIDATE_EMAIL)
        || !empty($input['website']) || preg_match('/[<>]/',$input['name']))
        respond(422,['error'=>'Use a valid name and email.']);
    rateCheck($db,'comment-network',ipKey(),300,50);
    rateCheck($db,'comment',$visitor,300,4);
    rateCheck($db,'comment-email',strtolower($input['email']),300,4);
    rateCheck($db,'duplicate',$id."\0".$input['body'],60,1);
    try {
        mm_call($db,'sp_comments_submit',[null,$id,null,$input['name'],$input['email'],$input['body']]);
    } catch(PDOException $e) {
        if ($e->getCode()==='45000') respond(422,['error'=>'Comment could not be submitted for this story.']);
        throw $e;
    }
    respond(202,['pending'=>true]);
}
