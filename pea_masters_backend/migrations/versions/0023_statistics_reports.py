"""Statistics reports: pages of visuals someone lays out themselves (app/statistics_reports.py). A report holds
the layout, never figures. Reports replace the boards of 0022, which are dropped with
their table. "published" is the copy the organization's other Admins and Coordinators see.

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-02
"""

from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        create table statistics_reports (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations (id),
          owner_user_id uuid not null references users (id),
          name text not null,
          definition jsonb not null,
          published jsonb,
          published_at timestamptz,
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now(),
          check ((published is null) = (published_at is null))
        );
        create index statistics_reports_organization on statistics_reports (organization_id);
        drop table statistics_boards;
    """)


def downgrade() -> None:
    op.execute("""
        drop table statistics_reports;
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
