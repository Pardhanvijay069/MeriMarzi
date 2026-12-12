-- MariaDB. Run once in the selected MeriMarzi core schema as the operator.
-- No privileges for HTTP users. A NULL cue list reads without writing.
ALTER TABLE tbposts ADD COLUMN IF NOT EXISTS narrationtext LONGTEXT NULL;
DELIMITER $$
CREATE PROCEDURE sp_mm_narration_v1(IN story_slug VARCHAR(191), IN expected_sha CHAR(64), IN cues LONGTEXT)
SQL SECURITY INVOKER
BEGIN
 DECLARE source_text, script_text, anchor_text, cue LONGTEXT CHARACTER SET utf8mb4;
 DECLARE raw_body LONGTEXT;
 DECLARE heading VARCHAR(255);
 DECLARE story_id BIGINT UNSIGNED;
 DECLARE idx, pos INT DEFAULT 0;
 DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
 START TRANSACTION;
 SELECT id,title,content,narrationtext INTO story_id,heading,raw_body,script_text
 FROM tbposts WHERE (slug=story_slug OR (story_slug IS NULL AND SHA2(CONCAT(title,CHAR(10),content),256)=expected_sha)) AND status='published' AND deleteon IS NULL FOR UPDATE;
 IF story_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Published story required'; END IF;
 SET source_text=CONCAT(heading,CHAR(10,10),REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(raw_body,'&quot;',CHAR(34)),'&#039;',CHAR(39)),'&lt;','<'),'&gt;','>'),'&amp;','&'));
 IF cues IS NOT NULL THEN
  IF expected_sha IS NULL OR SHA2(CONCAT(heading,CHAR(10),raw_body),256)<>expected_sha OR JSON_VALID(cues)<>1 OR JSON_TYPE(cues)<>'ARRAY' OR JSON_LENGTH(cues) NOT BETWEEN 1 AND 100 THEN
   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Check story fingerprint and cue list';
  END IF;
  SET script_text=source_text;
  WHILE idx<JSON_LENGTH(cues) DO
   SET anchor_text=JSON_UNQUOTE(JSON_EXTRACT(cues,CONCAT('$[',idx,'][0]')));
   SET cue=JSON_UNQUOTE(JSON_EXTRACT(cues,CONCAT('$[',idx,'][1]')));
   SET pos=LOCATE(BINARY anchor_text,BINARY script_text);
   IF cue IS NULL OR BINARY cue NOT IN ('calm','curious','nostalgic','soft tone','happy','chuckling','break','long-break','sarcastic','confident','hopeful','relaxed','surprised','whispering','emphasis','excited') OR anchor_text IS NULL OR anchor_text='' OR pos=0 OR LOCATE(BINARY anchor_text,BINARY script_text,pos+1)>0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Unknown cue or missing/ambiguous anchor';
   END IF;
   SET script_text=REPLACE(script_text,anchor_text,CONCAT('[',cue,'] ',anchor_text));
   SET idx=idx+1;
  END WHILE;
 END IF;
 IF script_text IS NULL OR BINARY REGEXP_REPLACE(script_text,'[[](calm|curious|nostalgic|soft tone|happy|chuckling|break|long-break|sarcastic|confident|hopeful|relaxed|surprised|whispering|emphasis|excited)[]] ','')<>BINARY source_text THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Missing or stale narration';
 END IF;
 IF cues IS NOT NULL THEN UPDATE tbposts SET narrationtext=script_text WHERE id=story_id; END IF;
 COMMIT;
 SELECT 's3-pro-free' AS model,script_text AS text, SHA2(script_text,256) AS digest;
END$$
DELIMITER ;
