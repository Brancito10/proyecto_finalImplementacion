from sqlalchemy.engine import make_url

from app import create_app
from app.config import Config

Config.SQLALCHEMY_DATABASE_URI = make_url(
    Config.SQLALCHEMY_DATABASE_URI
).update_query_dict({
    "Encrypt": "yes",
    "TrustServerCertificate": "no",
})

app = create_app()