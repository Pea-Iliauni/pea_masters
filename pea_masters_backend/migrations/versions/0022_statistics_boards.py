"""Statistics boards: a named, saved setup of Administration → Statistics (the evaluation set, the level, and the
sections and analyses chosen, in order, each with a note). A board holds the setup, never figures: whoever opens it
sees only the data they may see. The owner may share it with the organization's other Admins and Coordinators.

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-01
"""

from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        create table statistics_boards (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations (id),
          owner_user_id uuid not null references users (id),
          name text not null,
          definition jsonb not null,
          shared boolean not null default false,
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now()
        );
        create index statistics_boards_organization on statistics_boards (organization_id);
    """)


def downgrade() -> None:
    op.execute("drop table statistics_boards;")
