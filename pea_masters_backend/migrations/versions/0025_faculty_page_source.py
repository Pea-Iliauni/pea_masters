"""Research outputs can come from the person's page on faculty.iliauni.edu.ge (app/faculty_page.py): source 'faculty'.

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-21
"""

from alembic import op

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        alter table research_outputs drop constraint research_outputs_source_check;
        alter table research_outputs add constraint research_outputs_source_check
          check (source in ('manual', 'doi', 'wos', 'orcid', 'bibtex', 'cv', 'faculty'));
    """)


def downgrade() -> None:
    op.execute("""
        update research_outputs set source = 'manual' where source = 'faculty';
        alter table research_outputs drop constraint research_outputs_source_check;
        alter table research_outputs add constraint research_outputs_source_check
          check (source in ('manual', 'doi', 'wos', 'orcid', 'bibtex', 'cv'));
    """)
