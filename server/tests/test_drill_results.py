"""Результаты раздела «Тестирование» (тренажёр) сохраняются и видны в «Мои результаты»."""
import pathlib, pytest
from fastapi.testclient import TestClient
from app import structure, seed2

SERVER = pathlib.Path(__file__).resolve().parents[1]

@pytest.fixture
def client(db):
    structure.load_structure(str(SERVER / "structure.json")); structure.absorb_direction2()
    for n in ("k021", "k022", "k023"):
        structure.load_content(str(SERVER / "content" / f"content-{n}.json"))
    seed2.seed_structure_matrix()
    from app.main import app
    return TestClient(app, base_url="https://testserver")

def _register(client, email="d@t.kz"):
    r = client.post("/api/register", json={"full_name": "Тестер", "email": email, "password": "secret1",
                                           "org_name": "Клиника", "role_code": "pediatrician"})
    assert r.status_code == 200

def _run(client, db, right_n, count=4):
    """Проходит тест: первые right_n ответов верные, остальные нет. Возвращает (run, список вопросов)."""
    r = client.post("/api/drill/start", json={"course": "K02.3", "count": count}).json()
    qs = r["questions"]; assert r["run"] and len(qs) == count
    for i, q in enumerate(qs):
        correct = db.q("SELECT correct FROM questions WHERE code=%s", (q["code"],), one=True)["correct"]
        chosen = correct if i < right_n else (correct + 1) % 4
        a = client.post("/api/drill/check", json={"run": r["run"], "question": q["code"], "chosen": chosen}).json()
        assert a["right"] == (i < right_n)
    return r["run"], qs

def test_drill_is_saved_and_shown(client, db):
    _register(client)
    run, qs = _run(client, db, 3)
    fin = client.post("/api/drill/finish", json={"run": run}).json()
    assert (fin["pct"], fin["right"], fin["total"], fin["delta"]) == (75, 3, 4, None)
    # повторное завершение не меняет результат
    assert client.post("/api/drill/finish", json={"run": run}).json()["pct"] == 75
    res = client.get("/api/results").json()
    h = res["history"][0]
    assert (h["kind"], h["finished"], h["pct"], h["right"], h["total"]) == ("drill", True, 75, 3, 4)
    assert res["summary"]["tests"] == 1 and res["summary"]["avg_pct"] == 75 and res["summary"]["questions"] == 4
    assert sum(t["n"] for t in res["topics"]) == 4 and sum(t["right"] for t in res["topics"]) == 3

def test_second_run_shows_delta(client, db):
    _register(client)
    r1, _ = _run(client, db, 2); client.post("/api/drill/finish", json={"run": r1})
    r2, _ = _run(client, db, 4); fin = client.post("/api/drill/finish", json={"run": r2}).json()
    assert fin["pct"] == 100 and fin["delta"] == 50
    hist = client.get("/api/results").json()["history"]
    assert [h["pct"] for h in hist] == [100, 50] and hist[0]["delta"] == 50

def test_unfinished_run_listed_and_empty_run_hidden(client, db):
    _register(client)
    r = client.post("/api/drill/start", json={"course": "K02.3", "count": 4}).json()
    assert client.get("/api/results").json()["history"] == []          # ничего не ответили
    q = r["questions"][0]
    client.post("/api/drill/check", json={"run": r["run"], "question": q["code"], "chosen": 0})
    h = client.get("/api/results").json()["history"][0]
    assert h["finished"] is False and h["answered"] == 1 and h["pct"] is None

def test_foreign_run_not_writable_and_old_client_still_works(client, db):
    _register(client)
    run, qs = _run(client, db, 1)
    other = TestClient(client.app, base_url="https://testserver")
    assert other.post("/api/register", json={"full_name": "Другой", "email": "o@t.kz", "password": "secret1",
                                             "org_name": "Другая", "role_code": "pediatrician"}).status_code == 200
    assert other.post("/api/drill/finish", json={"run": run}).status_code == 404
    other.post("/api/drill/check", json={"run": run, "question": qs[0]["code"], "chosen": 0})
    assert db.q("SELECT count(*) n FROM drill_answers WHERE run_id=%s", (run,), one=True)["n"] == 4
    # вкладка со старым app.js не передаёт run: проверка работает, ответ не сохраняется
    a = other.post("/api/drill/check", json={"question": qs[0]["code"], "chosen": 0})
    assert a.status_code == 200 and "right" in a.json()
    assert other.get("/api/results").json()["history"] == []
