"""EVA, the AI assistant (app/assistant.py): questions and tokens per person, organization and day, for the daily and
monthly limits. Nothing of the chats themselves is stored. EVA's settings live in organizations.settings.

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-12
"""

from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        create table assistant_usage (
          organization_id uuid not null references organizations (id),
          user_id uuid not null references users (id),
          day date not null,
          questions integer not null default 0,
          input_tokens bigint not null default 0,
          output_tokens bigint not null default 0,
          primary key (organization_id, user_id, day)
        );
        create index assistant_usage_month on assistant_usage (organization_id, day);
    """)


def downgrade() -> None:
    op.execute("drop table assistant_usage;")
