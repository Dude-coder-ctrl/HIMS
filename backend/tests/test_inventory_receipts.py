def token_for(client, email):
    response = client.post("/api/v1/auth/login", json={"email": email, "password": "correct-password"})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_storekeeper_can_create_item_and_opening_transaction(client):
    headers = token_for(client, "storekeeper@example.com")
    category = client.get("/api/v1/categories", headers=headers)
    assert category.status_code == 200
    created_category = client.post("/api/v1/categories", headers=headers, json={"name": "Tools", "description": "Hand tools"})
    assert created_category.status_code == 403
    category_id = category.json()[0]["id"]
    item = client.post("/api/v1/items", headers=headers, json={"sku": "T-100", "name": "Test tool", "category_id": category_id, "unit": "each", "opening_quantity": 5, "unit_value": "2.50"})
    assert item.status_code == 201, item.text
    assert item.json()["quantity"] == 5
    transactions = client.get(f"/api/v1/items/{item.json()['id']}/transactions", headers=headers)
    assert transactions.status_code == 200
    assert transactions.json()[0]["type"] == "opening"


def test_receipt_posts_stock_and_persists_private_attachment_metadata(client, tmp_path, monkeypatch):
    from app.services import file_storage
    monkeypatch.setattr(file_storage, "get_settings", lambda: type("Settings", (), {"upload_dir": str(tmp_path)})())
    headers = token_for(client, "head@example.com")
    category = client.get("/api/v1/categories", headers=headers).json()[0]
    item = client.post("/api/v1/items", headers=headers, json={"sku": "R-100", "name": "Receipt test", "category_id": category["id"], "unit": "box", "opening_quantity": 2, "unit_value": "3.00"}).json()
    response = client.post("/api/v1/receipts", headers=headers, json={
        "supplier": "Vendor Ltd", "received_at": "2026-12-30T12:00:00Z", "purchase_type": "petty-cash", "petty_cash_amount": "8.00",
        "invoice_number": "INV-1", "lines": [{"item_id": item["id"], "quantity": 4, "supplier": "Vendor Ltd", "received_at": "2026-12-30T12:00:00Z", "invoice_number": "INV-1", "unit_cost": "2.00", "attachments": [{"file_name": "invoice.pdf", "mime_type": "application/pdf", "document_type": "invoice", "data_url": "data:application/pdf;base64,JVBERg=="}]}]
    })
    assert response.status_code == 201, response.text
    assert response.json()["total_quantity"] == 4
    assert response.json()["lines"][0]["attachments"][0]["file_name"] == "invoice.pdf"
    balance = client.get("/api/v1/balances", headers=headers).json()
    assert next(row for row in balance if row["item_id"] == item["id"])["quantity"] == 6
    attachment_id = response.json()["lines"][0]["attachments"][0]["id"]
    assert client.get(f"/api/v1/attachments/{attachment_id}", headers=headers).status_code == 200


def test_requisition_review_issue_and_department_receipt_confirmation(client):
    head = token_for(client, "head@example.com")
    storekeeper = token_for(client, "storekeeper@example.com")
    requester = token_for(client, "test@example.com")
    category = client.get("/api/v1/categories", headers=head).json()[0]
    item = client.post("/api/v1/items", headers=head, json={"sku": "ISS-1", "name": "Issue test", "category_id": category["id"], "unit": "each", "opening_quantity": 8, "unit_value": "1.25"}).json()
    created = client.post("/api/v1/requisitions", headers=requester, json={"purpose": "Classroom supplies", "status": "submitted", "lines": [{"item_id": item["id"], "quantity": 4, "purpose": "For a lab class"}]})
    assert created.status_code == 201, created.text
    request_id = created.json()["id"]
    assert client.get("/api/v1/requisitions", headers=requester).json()[0]["department"] == "Computer Science"
    reviewed = client.post(f"/api/v1/requisitions/{request_id}/review", headers=head, json={"decision": "approve"})
    assert reviewed.status_code == 200, reviewed.text
    issued = client.post(f"/api/v1/requisitions/{request_id}/issue", headers=storekeeper, json={"receiving_officer": "Ama Mensah", "lines": [{"quantity": 3, "serial_numbers": []}]})
    assert issued.status_code == 201, issued.text
    voucher_id = issued.json()["id"]
    assert issued.json()["lines"][0]["quantity"] == 3
    confirmed = client.post(f"/api/v1/vouchers/{voucher_id}/confirm", headers=requester)
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["received_by"] == "user-1"
    balance = client.get("/api/v1/balances", headers=head).json()
    assert next(row for row in balance if row["item_id"] == item["id"])["quantity"] == 5


def test_unserviceable_return_creates_board_survey_and_disposal_ledger_entry(client):
    head = token_for(client, "head@example.com")
    requester = token_for(client, "test@example.com")
    category = client.get("/api/v1/categories", headers=head).json()[0]
    item = client.post("/api/v1/items", headers=head, json={"sku": "BOS-1", "name": "Survey item", "category_id": category["id"], "unit": "each", "opening_quantity": 5, "unit_value": "4.00"}).json()
    returned = client.post("/api/v1/returns", headers=requester, json={"lines": [{"item_id": item["id"], "quantity": 2, "purpose": "Damaged in use"}]})
    assert returned.status_code == 201, returned.text
    line_id = returned.json()["lines"][0]["id"]
    reviewed = client.post(f"/api/v1/returns/{returned.json()['id']}/review", headers=head, json={"lines": [{"line_id": line_id, "classification": "unserviceable"}]})
    assert reviewed.status_code == 200, reviewed.text
    survey = client.get("/api/v1/board-surveys", headers=head).json()[0]
    for next_status in ("under-review", "approved-for-disposal", "disposed"):
        transitioned = client.post(f"/api/v1/board-surveys/{survey['id']}/transition", headers=head, json={"status": next_status})
        assert transitioned.status_code == 200, transitioned.text
        survey = transitioned.json()
    assert survey["status"] == "disposed"
    assert survey["disposal_transaction_id"]
