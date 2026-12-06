from datetime import datetime, UTC
from typing import cast

from flask import redirect, request, flash, url_for, Blueprint, jsonify
from flask_login import login_required, current_user
from sqlalchemy.exc import IntegrityError

from desire4memes.models import Meme, meme_schema
from desire4memes.extensions import db
from desire4memes.queries import get_recent_memes, get_oldest_memes
from desire4memes.routes import is_logged_in

api_bp = Blueprint("api", __name__)

@api_bp.post("/api/create")
@login_required
def post_create_meme():
    data = request.get_json()

    try:
        title: str | None = cast(str, data.get("title"))
        if title is None:
            title = "[Title not provided]"

        fabric: dict | None = cast(dict, data.get("fabric"))
        if fabric is None:
                    fabric = { }

        caption: str | None = cast(str, data.get("caption"))
        if caption is None:
                    caption = "[Caption not provided]"

        new_meme: Meme = Meme(user_id = current_user.username, title = title, fabric = fabric, caption = caption)
    
        db.session.add(new_meme)
        db.session.commit()
    
        return redirect(url_for("core.get_home")), 302
            
    except IntegrityError as error:
        print("DataBase Issue")
        print(error)
        flash("Database Issue")
        db.session.rollback()
    
    return "Something went wrong...", 422

@api_bp.get("/api/newest")
def api_get_recent_memes():
    memes = get_recent_memes()
    
    return jsonify({
        "timestamp": datetime.now(UTC).isoformat(),
        "count": len(memes),
        "data": meme_schema.dump(memes, many = True)
    })

@api_bp.get("/api/oldest")
def api_get_oldest_memes():
    memes = get_oldest_memes()

    return jsonify({
        "timestamp": datetime.now(UTC).isoformat(),
        "count": len(memes),
        "data": meme_schema.dump(memes, many = True)
    })