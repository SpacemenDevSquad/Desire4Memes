from typing import Dict

from flask_login import UserMixin
from sqlalchemy import String, Integer, LargeBinary, JSON, Boolean
from sqlalchemy.orm import Mapped, mapped_column, relationship
from marshmallow_sqlalchemy import SQLAlchemyAutoSchema
import marshmallow.fields as marshmallow_fields

from desire4memes.extensions import db

class Meme(db.Model):
    __tablename__ = "posts"
    id: Mapped[int] = mapped_column(Integer, primary_key = True)
    user_id: Mapped[str] = mapped_column(String(64), db.ForeignKey("users.username"), nullable = False)
    title: Mapped[str] = mapped_column(String(64), nullable = False)
    fabric: Mapped[Dict] = mapped_column(JSON, nullable = True)
    caption: Mapped[str] = mapped_column(String(128), nullable = True)

class MemeSchema(SQLAlchemyAutoSchema):
    class Meta:
        model = Meme
        load_instance = True
        include_relationships = False
        sqla_session = db.session

    user_id = marshmallow_fields.String()

meme_schema = MemeSchema()

class User(UserMixin, db.Model):
    __tablename__ = "users"
    username: Mapped[str] = mapped_column(String(64), primary_key = True)
    password: Mapped[bytes] = mapped_column(LargeBinary, nullable = False)
    is_admin: Mapped[bool] = mapped_column(Boolean, default = False, nullable = False)
    memes: Mapped[list[Meme]] = relationship(lazy = "dynamic")

    def get_id(self):
        return self.username