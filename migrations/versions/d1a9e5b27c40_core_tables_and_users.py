"""core tables, users and offer source

Idempotent: databases created earlier with `db.create_all()` already hold
some of these tables, so each step checks before it acts.

Revision ID: d1a9e5b27c40
Revises: c63f7a420f3c
"""
from alembic import op
import sqlalchemy as sa

revision = "d1a9e5b27c40"
down_revision = "c63f7a420f3c"
branch_labels = None
depends_on = None


def _tables():
    return set(sa.inspect(op.get_bind()).get_table_names())


def _columns(table):
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    existing = _tables()
    if "user" not in existing:
        op.create_table(
            "user",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("email", sa.String(200), nullable=False),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("password_hash", sa.String(255), nullable=False),
            sa.Column("created_at", sa.DateTime()),
        )
        op.create_index("ix_user_email", "user", ["email"], unique=True)
    if "flight" not in existing:
        op.create_table(
            "flight",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("flight_number", sa.String(10), nullable=False),
            sa.Column("airline", sa.String(100), nullable=False),
            sa.Column("origin", sa.String(3), nullable=False),
            sa.Column("destination", sa.String(3), nullable=False),
            sa.Column("origin_city", sa.String(100)),
            sa.Column("destination_city", sa.String(100)),
            sa.Column("departure_time", sa.DateTime(), nullable=False),
            sa.Column("arrival_time", sa.DateTime(), nullable=False),
            sa.Column("price", sa.Float(), nullable=False),
            sa.Column("seats_available", sa.Integer()),
            sa.Column("flight_class", sa.String(20)),
            sa.Column("source", sa.String(12), nullable=False, server_default="inventory"),
        )
    elif "source" not in _columns("flight"):
        op.add_column(
            "flight",
            sa.Column("source", sa.String(12), nullable=False, server_default="inventory"),
        )
    if "hotel" not in existing:
        op.create_table(
            "hotel",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("city", sa.String(100), nullable=False),
            sa.Column("country", sa.String(100), nullable=False),
            sa.Column("stars", sa.Integer()),
            sa.Column("price_per_night", sa.Float(), nullable=False),
            sa.Column("description", sa.Text()),
            sa.Column("amenities", sa.Text()),
            sa.Column("rooms_available", sa.Integer()),
            sa.Column("image_placeholder", sa.String(50)),
            sa.Column("source", sa.String(12), nullable=False, server_default="inventory"),
        )
    elif "source" not in _columns("hotel"):
        op.add_column(
            "hotel",
            sa.Column("source", sa.String(12), nullable=False, server_default="inventory"),
        )
    if "booking" not in existing:
        op.create_table(
            "booking",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("reference", sa.String(10), nullable=False, unique=True),
            sa.Column("booking_type", sa.String(20), nullable=False),
            sa.Column("flight_id", sa.Integer(), sa.ForeignKey("flight.id", ondelete="RESTRICT")),
            sa.Column("hotel_id", sa.Integer(), sa.ForeignKey("hotel.id", ondelete="RESTRICT")),
            sa.Column("guest_name", sa.String(200), nullable=False),
            sa.Column("guest_email", sa.String(200), nullable=False),
            sa.Column("guest_phone", sa.String(30)),
            sa.Column("passengers", sa.Integer()),
            sa.Column("check_in", sa.Date()),
            sa.Column("check_out", sa.Date()),
            sa.Column("total_price", sa.Float(), nullable=False),
            sa.Column("status", sa.String(20)),
            sa.Column("created_at", sa.DateTime()),
            sa.CheckConstraint("booking_type IN ('flight','hotel')", name="ck_booking_type"),
            sa.CheckConstraint(
                "(flight_id IS NOT NULL AND hotel_id IS NULL) OR "
                "(flight_id IS NULL AND hotel_id IS NOT NULL)",
                name="ck_booking_one_source",
            ),
        )


def downgrade():
    op.drop_table("booking")
    op.drop_table("hotel")
    op.drop_table("flight")
    op.drop_index("ix_user_email", table_name="user")
    op.drop_table("user")
