import os
from pathlib import Path
from sqlalchemy import event, text
from sqlmodel import Session, SQLModel, create_engine

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "reliefgrid.db"
DB_PATH = Path(os.getenv("RELIEFGRID_DB_PATH", str(DEFAULT_DB_PATH)))
DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})


@event.listens_for(engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def _ensure_additive_columns() -> None:
    """Safely add new nullable columns to existing SQLite tables without losing rows."""
    with engine.begin() as conn:
        sos_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(sosrequest)")).fetchall()]
        if sos_cols and "updated_at" not in sos_cols:
            conn.execute(text("ALTER TABLE sosrequest ADD COLUMN updated_at DATETIME"))
        if sos_cols and "client_request_id" not in sos_cols:
            conn.execute(text("ALTER TABLE sosrequest ADD COLUMN client_request_id VARCHAR"))
        if sos_cols:
            conn.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ix_sosrequest_client_request_id "
                    "ON sosrequest (client_request_id)"
                )
            )

        team_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(rescueteam)")).fetchall()]
        if team_cols and "equipment" not in team_cols:
            conn.execute(text("ALTER TABLE rescueteam ADD COLUMN equipment VARCHAR"))

        shelter_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(shelter)")).fetchall()]
        if shelter_cols:
            for col_name, col_def in (
                ("location_label", "VARCHAR"),
                ("facilities", "VARCHAR"),
                ("accessibility", "VARCHAR"),
                ("verified", "BOOLEAN DEFAULT 0"),
                ("is_demo", "BOOLEAN DEFAULT 1"),
                ("updated_at", "DATETIME"),
            ):
                if col_name not in shelter_cols:
                    conn.execute(text(f"ALTER TABLE shelter ADD COLUMN {col_name} {col_def}"))


def create_db_and_tables() -> None:
    SQLModel.metadata.create_all(engine)
    _ensure_additive_columns()


def get_session():
    with Session(engine) as session:
        yield session
