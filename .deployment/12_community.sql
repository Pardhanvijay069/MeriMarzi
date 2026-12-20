-- Select the MeriMarzi core schema. Additive migration, run once.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE tbsitehearts (
 postid BIGINT UNSIGNED NOT NULL, visitor BINARY(32) NOT NULL,
 PRIMARY KEY(postid,visitor), FOREIGN KEY(postid) REFERENCES tbposts(id)
) ENGINE=InnoDB;
CREATE TABLE tbsiterates (
 bucket BINARY(32) PRIMARY KEY, untiltime DATETIME NOT NULL, hits INT UNSIGNED NOT NULL,
 INDEX expires(untiltime)
) ENGINE=InnoDB;
DELIMITER $$
CREATE PROCEDURE sp_site_rate(IN k BINARY(32), IN ttl INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
 DELETE FROM tbsiterates WHERE untiltime<=UTC_TIMESTAMP() LIMIT 25;
 INSERT INTO tbsiterates VALUES(k,DATE_ADD(UTC_TIMESTAMP(),INTERVAL ttl SECOND),1)
 ON DUPLICATE KEY UPDATE hits=hits+1;
 SELECT hits FROM tbsiterates WHERE bucket=k;
END$$
CREATE PROCEDURE sp_site_totals(IN v BINARY(32), IN target BIGINT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
 SELECT CAST(p.id AS CHAR) AS id,
  (SELECT COUNT(*) FROM tbsitehearts h WHERE h.postid=p.id) AS likes,
  EXISTS(SELECT 1 FROM tbsitehearts h WHERE h.postid=p.id AND h.visitor=v) AS liked,
  (SELECT COUNT(*) FROM tbcomments c WHERE c.postid=p.id AND c.status='approved' AND c.deleteon IS NULL) AS comments
 FROM tbposts p JOIN tbusers u ON p.authorid=u.id AND u.status='active' AND u.deleteon IS NULL
 WHERE p.status='published' AND p.deleteon IS NULL AND (target IS NULL OR target=p.id);
END$$
CREATE PROCEDURE sp_site_heart(IN v BINARY(32), IN target BIGINT UNSIGNED, IN onoff TINYINT)
SQL SECURITY DEFINER
BEGIN
 IF onoff=1 THEN
  INSERT INTO tbsitehearts(postid,visitor)
   SELECT p.id,v FROM tbposts p JOIN tbusers u ON u.id=p.authorid AND u.status='active' AND u.deleteon IS NULL
    WHERE p.id=target AND p.status='published' AND p.deleteon IS NULL
   ON DUPLICATE KEY UPDATE visitor=v;
 ELSE
  DELETE FROM tbsitehearts WHERE postid=target AND visitor=v;
 END IF;
 CALL sp_site_totals(v,target);
END$$
CREATE PROCEDURE sp_site_queue(IN t BINARY(32))
SQL SECURITY DEFINER
BEGIN
 DECLARE uid BIGINT UNSIGNED;
 DECLARE r VARCHAR(40);
 CALL sp_mm_require_session(t,1,uid,r);
 IF r IS NULL OR r<>'admin' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Admin required'; END IF;
 SELECT CAST(c.id AS CHAR) AS id,c.guestname AS name,c.body,p.title,c.createon
 FROM tbcomments c JOIN tbposts p ON p.id=c.postid
 WHERE c.status='pending' AND c.deleteon IS NULL AND p.status='published' AND p.deleteon IS NULL
 ORDER BY c.createon,c.id LIMIT 100;
END$$
CREATE PROCEDURE sp_site_illustration(IN t BINARY(32), IN fname VARCHAR(255), IN stored VARCHAR(80), IN bytesize INT UNSIGNED, IN w INT, IN h INT, IN digest BINARY(32), IN alt VARCHAR(255), IN cap VARCHAR(500))
SQL SECURITY DEFINER
BEGIN
 DECLARE uid BIGINT UNSIGNED;
 DECLARE r VARCHAR(40);
 CALL sp_mm_require_session(t,1,uid,r);
 IF r IS NULL OR r<>'admin' OR stored NOT REGEXP '^[a-f0-9]{32}[.]webp$' THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid upload';
 END IF;
 INSERT INTO tbmedia(ownerid,filename,storedname,storagepath,mimetype,extension,sizebytes,width,height,checksum,alttext,caption,mediatype,status)
 VALUES(uid,fname,stored,'api/art/','image/webp','webp',bytesize,w,h,digest,alt,cap,'image','ready');
 SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id;
END$$
CREATE PROCEDURE sp_site_draft_art(IN t BINARY(32), IN target BIGINT UNSIGNED, IN art BIGINT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
 DECLARE uid BIGINT UNSIGNED;
 DECLARE r VARCHAR(40);
 CALL sp_mm_require_session(t,1,uid,r);
 UPDATE tbposts p JOIN tbmedia m ON m.id=art AND m.ownerid=p.authorid
 SET p.featuredmediaid=m.id
 WHERE p.id=target AND p.authorid=uid AND p.status='draft' AND p.deleteon IS NULL AND r='admin'
 AND m.status='ready' AND m.deleteon IS NULL AND m.purgeon IS NULL;
 IF ROW_COUNT()<>1 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Image unavailable'; END IF;
END$$
DELIMITER ;
