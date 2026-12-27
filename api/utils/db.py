import os
import psycopg2
from psycopg2.extras import Json, RealDictCursor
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


# --- RAG Helper (pgvector) ---
def insert_knowledge_doc(
    title: str,
    content: str,
    embedding: list[float],
    metadata: dict | None = None,
) -> int:
    conn = get_connection()
    if conn is None:
        raise RuntimeError("DATABASE_URL belum disetel.")
    vec_str = "[" + ",".join(str(x) for x in embedding) + "]"
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO knowledge_docs (title, content, embedding, metadata)
                    VALUES (%s, %s, %s::vector, %s::jsonb)
                    RETURNING id;
                    """,
                    (title, content, vec_str, Json(metadata or {})),
                )
                return cur.fetchone()[0]
    finally:
        conn.close()


def search_knowledge_docs(query_embedding: list[float], top_k: int = 3) -> list[dict]:
    conn = get_connection()
    if conn is None:
        raise RuntimeError("DATABASE_URL belum disetel.")
    vec_str = "[" + ",".join(str(x) for x in query_embedding) + "]"
    try:
        with conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    """
                    SELECT id, title, content, metadata,
                           1 - (embedding <=> %s::vector) AS similarity
                    FROM knowledge_docs
                    ORDER BY embedding <=> %s::vector
                    LIMIT %s;
                    """,
                    (vec_str, vec_str, top_k),
                )
                return [dict(row) for row in cur.fetchall()]
    finally:
        conn.close()


# --- SQL Analyst Helper (Read-Only Guard) ---
def run_readonly_sql(sql_query: str) -> list[dict]:
    conn = get_connection()
    if conn is None:
        raise RuntimeError("DATABASE_URL belum disetel.")
    cleaned = sql_query.strip().rstrip(";")
    if not cleaned.lower().startswith("select"):
        raise ValueError("Hanya query SELECT (read-only) yang diizinkan.")
    forbidden = ("insert ", "update ", "delete ", "drop ", "alter ", "truncate ")
    if any(kw in cleaned.lower() for kw in forbidden):
        raise ValueError("Query mengandung perintah yang dilarang.")
    try:
        with conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(cleaned)
                return [dict(row) for row in cur.fetchmany(50)]
    finally:
        conn.close()