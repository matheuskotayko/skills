# expect: GET /notes guarded
# expect: GET /notes/<int:note_id> open
# expect: DELETE /notes/<int:note_id> open
# expect: PUT /notes/<int:note_id> guarded
# expect: POST /notes/<int:note_id>/share guarded
# delete_note: login_required sits above the route decorator, so the route registered the unguarded function.
from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

bp = Blueprint("notes", __name__, url_prefix="/notes")


@bp.route("/", methods=["GET"])
@login_required
def list_notes():
    return jsonify([n.to_dict() for n in current_user.notes])


@bp.get("/<int:note_id>")
def get_note(note_id):
    return jsonify(Note.query.get_or_404(note_id).to_dict())


@login_required
@bp.delete("/<int:note_id>")
def delete_note(note_id):
    Note.query.filter_by(id=note_id).delete()
    return "", 204


@bp.route("/<int:note_id>", methods=["PUT"])
@login_required
@admin_required
def update_note(note_id):
    return jsonify(Note.update(note_id, request.json).to_dict())


@bp.post("/<int:note_id>/share")
@jwt_required()
def share_note(note_id):
    return jsonify(Note.share(note_id, request.json["email"]))
