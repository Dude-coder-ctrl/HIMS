from uuid import uuid4

from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models import Category, InventoryBalance, InventoryTransaction, Item, User

SEED_USERS = [
    ("seed-head-of-stores", "Head of Stores", "head.of.stores@htu.edu.gh", "head-of-stores", None),
    ("seed-storekeeper", "Storekeeper", "storekeeper@htu.edu.gh", "storekeeper", None),
    ("seed-requesting-unit", "Requesting Unit", "requesting.unit@htu.edu.gh", "department-user", "Computer Science"),
    ("seed-finance-director", "Finance Director", "director.finance@htu.edu.gh", "director-finance", None),
    ("seed-auditor", "Auditor", "auditor@htu.edu.gh", "internal-audit", None),
]


def seed_users() -> None:
    password = get_settings().seed_password
    if len(password) < 12:
        raise RuntimeError("Set SEED_PASSWORD to at least 12 characters before seeding test users")
    from app.models.department import Department

    with SessionLocal.begin() as db:
        departments: dict[str, Department] = {}
        for _, _, _, _, department_name in SEED_USERS:
            if department_name and department_name not in departments:
                department = db.scalar(select(Department).where(Department.name == department_name))
                if department is None:
                    department = Department(id=str(uuid4()), name=department_name)
                    db.add(department)
                    db.flush()
                departments[department_name] = department
        for user_id, name, email, role, department_name in SEED_USERS:
            user = db.scalar(select(User).where(User.email == email))
            if user is None:
                db.add(User(id=user_id, name=name, email=email, password_hash=hash_password(password), role=role, department_id=departments[department_name].id if department_name else None))
        db.flush()
        head = db.get(User, "seed-head-of-stores")
        category_rows = [
            ("seed-category-stationery", "Stationery", "Everyday office and classroom supplies"),
            ("seed-category-teaching", "Teaching materials", "Teaching and learning resources"),
            ("seed-category-it", "IT accessories", "Computer accessories and peripherals"),
        ]
        categories: dict[str, Category] = {}
        for category_id, name, description in category_rows:
            category = db.scalar(select(Category).where(Category.name == name))
            if category is None:
                category = Category(id=category_id, name=name, description=description)
                db.add(category)
                db.flush()
            categories[name] = category
        if head:
            item_rows = [
                ("seed-item-paper", "ST-014", "A4 copier paper", "Stationery", "ream", 40, 80, 5, 72, 180),
                ("seed-item-markers", "ST-028", "Whiteboard markers", "Stationery", "box", 10, 25, 7, 48, 60),
                ("seed-item-toner", "IT-021", "Printer toner", "IT accessories", "cartridge", 4, 8, 10, 310, 12),
            ]
            for item_id, sku, name, category_name, unit, minimum, reorder, lead, unit_value, quantity in item_rows:
                item = db.scalar(select(Item).where(Item.sku == sku))
                if item is not None:
                    continue
                item = Item(id=item_id, sku=sku, name=name, category_id=categories[category_name].id, unit=unit, minimum_quantity=minimum, reorder_level=reorder, lead_time_days=lead, unit_value=unit_value, created_by=head.id)
                db.add(item)
                db.flush()
                value = unit_value * quantity
                db.add(InventoryBalance(item_id=item.id, quantity=quantity, value=value))
                db.add(InventoryTransaction(id=f"seed-opening-{item.id}", reference=f"OPEN-{sku}", type="opening", item_id=item.id, quantity=quantity, unit_value=unit_value, occurred_at=item.created_at, posted_by=head.id, purpose="Seed opening stock"))


if __name__ == "__main__":
    seed_users()
    print("Seed users are ready.")

