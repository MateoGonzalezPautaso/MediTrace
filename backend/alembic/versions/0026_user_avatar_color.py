"""user avatar color

Revision ID: 0026
Revises: 0025
Create Date: 2026-11-16 18:00:00

The color the person chose for the initials of their avatar in «Mi perfil».
Nullable: existing accounts keep the default color. The check, written by hand
(autogenerate does not detect it), only accepts the palette names of
``app.models.user.AVATAR_COLORS``. The downgrade only loses the chosen colors.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0026"
down_revision: str | Sequence[str] | None = "0025"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.add_column(sa.Column("avatar_color", sa.String(length=16), nullable=True))
        batch_op.create_check_constraint(
            "ck_users_avatar_color",
            "avatar_color IS NULL OR avatar_color IN "
            "('teal', 'blue', 'green', 'amber', 'rose', 'violet')",
        )


def downgrade() -> None:
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.drop_constraint("ck_users_avatar_color", type_="check")
        batch_op.drop_column("avatar_color")
