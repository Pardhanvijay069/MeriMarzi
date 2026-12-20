-- Additive migration. Run once in the database used by the PHP web CALL principal.
-- Grant EXECUTE only on these procedures to the web principal, not on tables.
CREATE TABLE mm_writer_accounts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  google_sub VARBINARY(255) NOT NULL UNIQUE
) ENGINE=InnoDB;
CREATE TABLE mm_writer_challenges (
  digest BINARY(32) PRIMARY KEY,
  expires DATETIME NOT NULL,
  KEY (expires)
) ENGINE=InnoDB;
CREATE TABLE mm_writer_sessions (
  digest BINARY(32) PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  expires DATETIME NOT NULL,
  KEY (expires),
  FOREIGN KEY (account_id) REFERENCES mm_writer_accounts(id)
) ENGINE=InnoDB;
CREATE TABLE mm_writer_stories (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  request_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  slug CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  title VARCHAR(120) NOT NULL,
  byline VARCHAR(80) NOT NULL,
  excerpt VARCHAR(350) NOT NULL,
  body MEDIUMTEXT NOT NULL,
  published_at DATETIME NOT NULL,
  hidden_at DATETIME DEFAULT NULL,
  UNIQUE KEY (account_id,request_id),
  FOREIGN KEY (account_id) REFERENCES mm_writer_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DELIMITER //
CREATE PROCEDURE sp_mm_writer_challenge(IN p_digest BINARY(32)) SQL SECURITY DEFINER
BEGIN
  DELETE FROM mm_writer_challenges WHERE expires < UTC_TIMESTAMP() LIMIT 500;
  INSERT INTO mm_writer_challenges VALUES (p_digest,UTC_TIMESTAMP()+INTERVAL 5 MINUTE);
END//
CREATE PROCEDURE sp_mm_writer_sign_in(IN p_nonce BINARY(32), IN p_sub VARBINARY(255), IN p_digest BINARY(32), IN p_old BINARY(32)) SQL SECURITY DEFINER
issue: BEGIN
  DECLARE aid BIGINT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  DELETE FROM mm_writer_challenges WHERE digest=p_nonce AND expires>=UTC_TIMESTAMP();
  IF ROW_COUNT()<>1 THEN
    ROLLBACK; SELECT 0 AS signed_in; LEAVE issue;
  END IF;
  INSERT INTO mm_writer_accounts (google_sub) VALUES (p_sub) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id);
  SET aid=LAST_INSERT_ID();
  DELETE FROM mm_writer_sessions WHERE digest=p_old;
  INSERT INTO mm_writer_sessions VALUES (p_digest,aid,UTC_TIMESTAMP()+INTERVAL 7 DAY);
  COMMIT;
  SELECT 1 AS signed_in;
END//
CREATE PROCEDURE sp_mm_writer_resolve(IN p_digest BINARY(32)) SQL SECURITY DEFINER
  SELECT account_id AS id FROM mm_writer_sessions WHERE digest=p_digest AND expires>UTC_TIMESTAMP()//
CREATE PROCEDURE sp_mm_writer_logout(IN p_digest BINARY(32)) SQL SECURITY DEFINER
  DELETE FROM mm_writer_sessions WHERE digest=p_digest OR expires<UTC_TIMESTAMP()//
CREATE PROCEDURE sp_mm_writer_publish(IN p_digest BINARY(32), IN p_request CHAR(32), IN p_slug CHAR(32),
  IN p_title VARCHAR(120), IN p_byline VARCHAR(80), IN p_excerpt VARCHAR(350), IN p_body MEDIUMTEXT) SQL SECURITY DEFINER
publishing: BEGIN
  DECLARE aid BIGINT UNSIGNED DEFAULT NULL;
  SELECT account_id INTO aid FROM mm_writer_sessions WHERE digest=p_digest AND expires>UTC_TIMESTAMP();
  IF aid IS NULL THEN LEAVE publishing; END IF;
  INSERT INTO mm_writer_stories (account_id,request_id,slug,title,byline,excerpt,body,published_at)
    VALUES (aid,p_request,p_slug,p_title,p_byline,p_excerpt,p_body,UTC_TIMESTAMP())
    ON DUPLICATE KEY UPDATE id=id;
  SELECT slug FROM mm_writer_stories WHERE account_id=aid AND request_id=p_request AND hidden_at IS NULL;
END//
CREATE PROCEDURE sp_mm_writer_feed(IN p_before BIGINT UNSIGNED) SQL SECURITY DEFINER
  SELECT id,slug,title,byline,excerpt,published_at FROM mm_writer_stories
  WHERE hidden_at IS NULL AND (p_before IS NULL OR id<p_before) ORDER BY id DESC LIMIT 21//
CREATE PROCEDURE sp_mm_writer_story(IN p_slug CHAR(32)) SQL SECURITY DEFINER
  SELECT slug,title,byline,excerpt,body,published_at FROM mm_writer_stories WHERE slug=p_slug AND hidden_at IS NULL//
CREATE PROCEDURE sp_mm_writer_hide(IN p_slug CHAR(32)) SQL SECURITY DEFINER
BEGIN
  UPDATE mm_writer_stories SET hidden_at=UTC_TIMESTAMP() WHERE slug=p_slug AND hidden_at IS NULL;
  SELECT ROW_COUNT() AS hidden;
END//
DELIMITER ;
