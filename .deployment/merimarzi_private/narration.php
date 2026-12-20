<?php
declare(strict_types=1);

// Production only permits authenticated cue editing. Generation is loopback-only.
function narrationEngines(): array {
    $lab = dirname(__DIR__) . '/.local/voice-lab';
    $ready = is_file("$lab/parler-venv/Scripts/python.exe") && function_exists('proc_open')
        && is_dir("$lab/hf-cache/hub/models--ai4bharat--indic-parler-tts/snapshots")
        && is_dir("$lab/hf-cache/hub/models--google--flan-t5-large/snapshots");
    $fish = function_exists('curl_init') && preg_match('/\A[!-~]+\z/', (string)getenv('FISH_API_KEY'))
        && preg_match('/\A[A-Za-z0-9_-]{1,128}\z/', (string)getenv('FISH_REFERENCE_ID'));
    // Recheck the provider's terms before extending the free testing window.
    $expired = time() >= strtotime('2027-01-01 00:00:00 +1400');
    return ['offline'=>$ready, 'fish'=>$fish && !$expired, 'expired'=>$expired];
}

function narrationOffline(string $script, string $pronunciation): string {
    $lab = dirname(__DIR__) . '/.local/voice-lab';
    $python = "$lab/parler-venv/Scripts/python.exe";
    $command = [$python, '-B', __DIR__ . '/indic_preview.py', '--report'];
    $pipes = [];
    $process = proc_open($command, [['pipe','r'], ['pipe','w'], ['file','NUL','a']], $pipes, $lab, null,
        ['bypass_shell'=>true,'create_process_group'=>true,'create_new_console'=>false]);
    if (!is_resource($process)) respond(503,['error'=>'Indic Parler could not start.']);
    fwrite($pipes[0],json_encode(['script'=>$script, 'pronunciation'=>$pronunciation], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
    fclose($pipes[0]);
    $stats = json_decode((string)fgets($pipes[1], 256), true);
    $wav = stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    $code = proc_close($process);
    if ($code !== 0 || substr($wav,0,4)!=='RIFF' || substr($wav,8,4)!=='WAVE' || strlen($wav)<1000) {
        respond(502,['error'=>'Offline generation failed. Check the model cache and available GPU memory, then try a shorter passage.']);
    }
    if (isset($stats['device'], $stats['load'], $stats['synth'])) {
        header('X-Voice-Device: '.($stats['device']==='cuda' ? 'GPU' : 'CPU'));
        header('X-Voice-Graphs: '.(!empty($stats['graphs']) ? 'on' : 'off'));
        header('X-Voice-Load: '.(float)$stats['load']);
        header('X-Voice-Synthesis: '.(float)$stats['synth']);
    }
    return $wav;
}

function narrationFish(string $script): string {
    $curl = curl_init('https://api.fish.audio/v1/tts');
    curl_setopt_array($curl, [
        CURLOPT_POST=>true, CURLOPT_RETURNTRANSFER=>true, CURLOPT_FOLLOWLOCATION=>false,
        CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS, CURLOPT_CONNECTTIMEOUT=>10, CURLOPT_TIMEOUT=>120,
        CURLOPT_HTTPHEADER=>['Content-Type: application/json','model: s3-pro-free','Authorization: Bearer '.getenv('FISH_API_KEY')],
        CURLOPT_POSTFIELDS=>json_encode(['text'=>$script,'reference_id'=>getenv('FISH_REFERENCE_ID'),'format'=>'mp3'],
            JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
    ]);
    $data = curl_exec($curl);
    $code = curl_getinfo($curl, CURLINFO_HTTP_CODE);
    $type = (string)curl_getinfo($curl, CURLINFO_CONTENT_TYPE);
    if ($code !== 200 || !$data || !str_starts_with($type,'audio/') || strlen($data)<256) {
        respond(502,['error'=>match($code) {
            401,403=>'Check the private Fish API key and voice access.',
            402=>'Free generation unavailable. No paid retry.',
            429=>'Fish free limit reached. Try again later.',
            default=>'Fish Audio did not return audio. Try offline or check the free model and connection.'
        }]);
    }
    return $data;
}

function narrationRequest(PDO $db, array $input, bool $local = false): never {
    $action = $input['action'] ?? '';
    if (!$local && !in_array($action,['status','read','save'],true)) respond(403,['error'=>'Use the local voice studio for audio generation.']);
    $engines = $local ? narrationEngines() : ['offline'=>false,'fish'=>false,'editorOnly'=>true];
    if ($action === 'status') respond(200, $engines);
    $script = $input['script'] ?? null;
    if (in_array($action,['read','save'],true)) {
        $id = $input['id'] ?? null;
        $version = $input['version'] ?? null;
        $digest = $input['digest'] ?? null;
        if (!is_string($id) || !preg_match('/^[1-9][0-9]{0,19}$/D',$id) || !is_int($version) || $version<1 ||
            ($action==='save' && (!is_string($script) || !is_string($digest) || !preg_match('/^[0-9a-f]{64}$/D',$digest)))) {
            respond(400,['error'=>'Missing story or revision details.']);
        }
        try {
            $result = mm_call_one($db,'sp_site_author_narration',[
                hashSession($_COOKIE['mm_session']),$id,$version,
                $action==='save' ? $digest : null, $action==='save' ? $script : null
            ],[0=>PDO::PARAM_LOB,2=>PDO::PARAM_INT]);
        } catch (PDOException $e) {
            $message = $e->errorInfo[2] ?? '';
            if ($message === 'Author required') respond(403,['error'=>'Only the author can manage this narration.']);
            if ($message === 'Narration must preserve original text') respond(422,['error'=>'Change only voice cues. Keep the story words unchanged.']);
            if (in_array($message,['Story changed','Narration changed'],true)) respond(409,['error'=>'Another edit was saved. Reopen this story.']);
            throw $e;
        }
        respond(200,$result);
    }
    $engine = $input['engine'] ?? null;
    if ($action!=='generate' || !in_array($engine,['offline','fish'],true) || !is_string($script) || trim($script)==='') {
        respond(400,['error'=>'Select an engine and enter a story.']);
    }
    if (mb_strlen($script,'UTF-8')>2400 || preg_match_all('/\[[a-z -]+\] /i',$script)>40 || !preg_match('/[\p{L}\p{N}]/u',$script)) {
        respond(422,['error'=>'Use a shorter passage with up to 2,400 characters and 40 cues.']);
    }
    if ($engine==='fish' && ($input['sendToFish']??false)!==true) respond(400,['error'=>'Confirm sending this passage to Fish Audio.']);
    if (!$engines[$engine]) respond(503,['error'=>$engine==='fish' ? 'Fish free preview is unavailable. Check configuration and free access.' : 'Local Indic Parler is unavailable.']);
    set_time_limit(0);
    $pronunciation = $input['pronunciation'] ?? 'v2';
    if (!in_array($pronunciation, ['v2','original','mixed','phonetic'], true)) respond(422,['error'=>'Unknown pronunciation mode.']);
    $bytes = $engine==='offline' ? narrationOffline($script, $pronunciation) : narrationFish($script);
    header('Content-Type: '.($engine==='offline' ? 'audio/wav' : 'audio/mpeg'));
    header('Content-Length: '.strlen($bytes));
    echo $bytes;
    exit;
}
