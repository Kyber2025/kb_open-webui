"""Pin a paid renewal to the subscription selected at checkout."""
from alembic import op
import sqlalchemy as sa

revision = 'f8c9d0e1f2a3'
down_revision = 'f7b8c9d0e1f2'
branch_labels = depends_on = None


def upgrade():
    op.add_column('commerce_transaction', sa.Column('renewal_subscription_id', sa.String(), nullable=True))


def downgrade():
    op.drop_column('commerce_transaction', 'renewal_subscription_id')
