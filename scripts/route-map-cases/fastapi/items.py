# expect: GET /items open
# expect: GET /items/{item_id} guarded
# expect: DELETE /items/{item_id} guarded
# expect: POST /items guarded
# expect: GET /items/{item_id}/history open
from typing import Annotated

from fastapi import APIRouter, Depends

router = APIRouter(prefix="/items", tags=["items"])


@router.get("/")
async def list_items(db: Session = Depends(get_db)):
    return db.query(Item).all()


@router.get("/{item_id}")
async def read_item(item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.get(Item, item_id)


@router.delete("/{item_id}", dependencies=[Depends(require_admin)])
async def delete_item(item_id: int, db: Session = Depends(get_db)):
    db.delete(db.get(Item, item_id))


@router.post("/", status_code=201)
async def create_item(item: ItemIn, current_user: Annotated[User, Depends(get_current_active_user)]):
    return Item.create(item, owner=current_user)


@router.get("/{item_id}/history")
async def item_history(item_id: int, db: Session = Depends(get_db)):
    return db.query(History).filter_by(item_id=item_id).all()
