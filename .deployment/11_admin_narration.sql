-- Requires tbposts.narrationtext from narration.sql. Grant only this routine to the web user.
DELIMITER $$
CREATE PROCEDURE sp_site_author_narration(
 IN p_token BINARY(32), IN p_id BIGINT UNSIGNED, IN p_version INT UNSIGNED,
 IN p_expected CHAR(64), IN p_script LONGTEXT
) SQL SECURITY DEFINER
BEGIN
 DECLARE uid BIGINT UNSIGNED;
 DECLARE user_role VARCHAR(40);
 DECLARE current_version INT UNSIGNED;
 DECLARE original_text, stored_script LONGTEXT;
 DECLARE cue_pattern VARCHAR(300) DEFAULT '[[](calm|curious|nostalgic|soft tone|happy|chuckling|break|long-break|sarcastic|confident|hopeful|relaxed|surprised|whispering|emphasis|excited)[]] ';
 DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
 START TRANSACTION;
 CALL sp_mm_require_session(p_token,1,uid,user_role);
 IF user_role IS NULL OR user_role <> 'admin' THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Author required';
 END IF;
 SELECT version, narrationtext,
   CONCAT(title,CHAR(10,10),REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(content,
     '&quot;',CHAR(34)),'&#039;',CHAR(39)),'&lt;','<'),'&gt;','>'),'&amp;','&'))
 INTO current_version,stored_script,original_text
 FROM tbposts WHERE id=p_id AND authorid=uid AND status='published' AND deleteon IS NULL FOR UPDATE;
 IF current_version IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Author required'; END IF;
 IF p_version IS NULL OR current_version<>p_version THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Story changed';
 END IF;
 IF p_script IS NOT NULL THEN
  IF p_expected IS NULL OR BINARY p_expected<>BINARY SHA2(COALESCE(stored_script,''),256) THEN
   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Narration changed';
  END IF;
  IF OCTET_LENGTH(p_script)>450000 OR BINARY REGEXP_REPLACE(p_script,cue_pattern,'')<>BINARY original_text THEN
   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Narration must preserve original text';
  END IF;
  UPDATE tbposts SET narrationtext=p_script WHERE id=p_id;
  SET stored_script=p_script;
 END IF;
 COMMIT;
 SELECT SHA2(COALESCE(stored_script,''),256) AS digest,
  IF(BINARY REGEXP_REPLACE(stored_script,cue_pattern,'')=BINARY original_text,stored_script,NULL) AS script;
END$$
DELIMITER ;
