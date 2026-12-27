import os
import psycopg2
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

def get_connection():
    if not DATABASE_URL:
        return None
    return psycopg2.connect(DATABASE_URL)

def log_workflow(
    module: str,
    input_text: str,
    output_text: str,
    latency_ms: float,
    division: str | None = None,
    quality_passed: bool = True,
) -> bool:
    conn = get_connection()
    if conn is None:
        return False
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO workflow_logs (module, division, input_text, output_text, latency_ms, quality_passed)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (module, division, input_text, output_text, latency_ms, quality_passed),
                )
        return True
    except Exception as exc:
        print(f"[DB Log Warning] {exc}")
        return False
    finally:
        conn.close()