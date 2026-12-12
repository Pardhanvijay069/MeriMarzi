"""Run on a local test database with the narration migration installed."""
import os
import subprocess

def run(statement, rejected=None):
    # Each connection shadows tbposts only for its own session.
    setup = """
    CREATE TEMPORARY TABLE tbposts (
      id BIGINT PRIMARY KEY, authorid BIGINT, title VARCHAR(255), slug VARCHAR(191),
      content LONGTEXT, status VARCHAR(30), narrationtext LONGTEXT, deleteon DATETIME
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    INSERT INTO tbposts (id,authorid,title,slug,content,status,narrationtext)
      VALUES (1,1,'Demo','demo','hello hello','published','old');
    """
    args = [os.getenv("MYSQL_CLIENT","mysql"), "-h", "127.0.0.1",
            "-u", os.environ["MM_OPERATOR_USER"], "-N", os.environ["MM_OPERATOR_DATABASE"]]
    result = subprocess.run(args, input=setup + statement, text=True, capture_output=True, check=False)
    if rejected:
        assert result.returncode and rejected in result.stderr, result.stderr
    else:
        assert result.returncode == 0, result.stderr
        assert result.stdout.count("s3-pro-free") == 2
        assert result.stdout.count("[curious] Demo") == 2
    print(rejected or "Saved and retrieved with original words", "OK")

read = "CALL sp_mm_narration_v1('demo',NULL,NULL);"
fingerprint = "SHA2(CONCAT('Demo',CHAR(10),'hello hello'),256)"
def save(anchor, cue, sha=fingerprint):
    return f"""CALL sp_mm_narration_v1('demo',{sha},'[["{anchor}","{cue}"]]');"""

run(save("Demo","curious") + read)
run(read, "stale narration")
run(save("hello","calm"), "ambiguous anchor")
run(save("absent","calm"), "missing/ambiguous anchor")
run(save("Demo","unsupported"), "Unknown cue")
run(save("Demo","calm","REPEAT('1',64)"), "fingerprint")
run("CALL sp_mm_narration_v1('absent',NULL,NULL);", "Published story required")
