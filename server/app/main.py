import os, json, random, asyncio, glob, logging, datetime as dt
from fastapi import FastAPI, Request, HTTPException, Body
from fastapi.responses import FileResponse, JSONResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from . import db, auth, logic, api2, video, structure, seed2, verify_page, content_kk

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATIC = os.path.join(BASE, "static")
COMPLAINTS_TO_FREEZE = 3

app = FastAPI(title="LMS НПА РК", docs_url=None, redoc_url=None)
app.include_router(api2.r)

def _apply_schema(name):
    here = os.path.dirname(os.path.abspath(__file__))
    p = os.path.join(here, name)
    if os.path.exists(p):
        with open(p, encoding="utf-8") as f, db.pool.connection() as conn, conn.cursor() as cur:
            cur.execute(f.read())

async def _deadline_loop():
    while True:
        try:
            logic.scan_deadlines()
        except Exception as e:
            print("scan_deadlines:", e)
        await asyncio.sleep(3600)

def _load_all_content(folder):
    failed = []
    for cp in sorted(glob.glob(os.path.join(folder, "content-k*.json"))):
        try:
            structure.load_content(cp)
        except Exception:   # битый файл не валит старт; остальные грузятся
            logging.exception("load_content: не загружен %s", cp)
            failed.append(cp)
    return failed

@app.on_event("startup")
async def _startup():
    _apply_schema("schema.sql")
    _apply_schema("schema2.sql")
    _apply_schema("schema3.sql")
    _apply_schema("schema4.sql")
    _apply_schema("schema5.sql")
    # порядок: сид прежних курсов (в проде уже есть), структура, поглощение; всё идемпотентно
    sp = os.path.join(BASE, "structure.json")
    if os.path.exists(sp) and db.q("SELECT 1 FROM courses LIMIT 1", one=True):
        structure.load_structure(sp)
        structure.absorb_direction2()
        structure.absorb_direction1()
        _load_all_content(os.path.join(BASE, "content"))
        try:   # файлы тем (презентации и т. п.); сбой не валит старт
            seed2.load_materials(os.path.join(BASE, "content", "materials.json"))
        except Exception:
            logging.exception("load_materials: не загружены материалы тем")
        # матрица для планируемых курсов — один раз, чтобы правки руководителя не отменялись при рестарте
        if not db.q("""SELECT 1 FROM role_courses r JOIN courses c ON c.code=r.course_code
                       WHERE c.status='планируется' LIMIT 1""", one=True):
            seed2.seed_structure_matrix()
    asyncio.create_task(_deadline_loop())

def me(request, required=True):
    return auth.current_user(request, required)

def cert_code(user_id, course_code):
    h = abs(hash(f"{user_id}|{course_code}")) % (36 ** 6)
    s, n = "", h
    for _ in range(6):
        s = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"[n % 36] + s
        n //= 36
    return f"NPA-{s}-26"

# ---------- регистрация и вход ----------
@app.post("/api/register")
def register(data: dict = Body(...)):
    for k in ["full_name", "email", "password", "org_name"]:
        if not str(data.get(k, "")).strip():
            raise HTTPException(400, f"Не заполнено обязательное поле: {k}")
    if len(str(data["password"])) < 6:
        raise HTTPException(400, "Пароль должен быть не короче 6 символов")
    email = data["email"].strip().lower()
    if db.q("SELECT 1 FROM users WHERE email=%s", (email,), one=True):
        raise HTTPException(400, "Пользователь с таким e-mail уже зарегистрирован")

    org = db.q("SELECT id FROM organizations WHERE lower(name)=lower(%s)", (data["org_name"].strip(),), one=True)
    first_in_org = org is None
    if not org:
        org = db.q("INSERT INTO organizations(name,bin) VALUES(%s,%s) RETURNING id",
                   (data["org_name"].strip(), data.get("bin")), one=True)
    else:
        sub = logic.sub_status(org["id"])
        if sub["limit"] is not None and sub["left"] <= 0:
            raise HTTPException(402, f"Достигнут лимит тарифа «{sub['title']}»: {sub['limit']} пользователей. "
                                     "Руководителю нужно докупить лицензии или сменить тариф.")
        if not sub["active"]:
            raise HTTPException(402, "Подписка организации не активна. Обратитесь к руководителю.")

    role = None
    if data.get("role_code"):
        role = db.q("SELECT id, code, can_manage_org FROM roles WHERE code=%s", (data["role_code"],), one=True)
    is_admin = first_in_org or bool(role and role["can_manage_org"])
    u = db.q("""INSERT INTO users(org_id,full_name,phone,email,password_hash,role_id,department,
                                  experience_years,qualification,is_org_admin)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
             (org["id"], data["full_name"].strip(), data.get("phone"), email,
              auth.hash_password(data["password"]), role["id"] if role else None,
              data.get("department"), data.get("experience_years"), data.get("qualification"),
              is_admin), one=True)
    n = logic.apply_role_assignments(u["id"], role["code"] if role else None)
    token = auth.new_session(u["id"])
    r = JSONResponse({"ok": True, "org_created": first_in_org, "assigned": n})
    r.set_cookie(auth.COOKIE, token, httponly=True, samesite="lax", max_age=auth.SESSION_DAYS*86400, secure=True)
    return r

@app.post("/api/login")
def login(data: dict = Body(...)):
    email = str(data.get("email", "")).strip().lower()
    row = db.q("SELECT id,password_hash,is_active FROM users WHERE email=%s", (email,), one=True)
    if not row or not auth.check_password(str(data.get("password", "")), row["password_hash"]):
        raise HTTPException(401, "Неверный e-mail или пароль")
    if not row["is_active"]:
        raise HTTPException(403, "Учётная запись отключена")
    db.ex("UPDATE users SET last_login=now() WHERE id=%s", (row["id"],))
    token = auth.new_session(row["id"])
    r = JSONResponse({"ok": True})
    r.set_cookie(auth.COOKIE, token, httponly=True, samesite="lax", max_age=auth.SESSION_DAYS*86400, secure=True)
    return r

@app.post("/api/logout")
def logout(request: Request):
    auth.drop_session(request.cookies.get(auth.COOKIE))
    r = JSONResponse({"ok": True})
    r.delete_cookie(auth.COOKIE)
    return r

@app.get("/api/me")
def api_me(request: Request):
    u = me(request, required=False)
    if not u:
        return {"auth": False, "roles": db.q("SELECT code,title FROM roles ORDER BY sort,title")}
    return {"auth": True, "user": {
        "id": u["id"], "full_name": u["full_name"], "email": u["email"], "phone": u["phone"],
        "org": u["org_name"], "role": u["role_title"], "role_code": u["role_code"],
        "department": u["department"], "is_org_admin": u["is_org_admin"],
        "is_region_admin": bool(u.get("is_region_admin"))}}

def _kk_response(request, pack):
    _, gz, etag, raw = pack
    hdr = {"ETag": etag, "Cache-Control": "private, no-cache", "Vary": "Accept-Encoding, Cookie"}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=hdr)
    if "gzip" in request.headers.get("accept-encoding", ""):
        hdr["Content-Encoding"] = "gzip"
        return Response(gz, media_type="application/json", headers=hdr)
    return Response(raw, media_type="application/json", headers=hdr)

@app.get("/api/content-kk")
def api_content_kk(request: Request):
    """Казахский перевод пояснений, вводных текстов и названий актов {русский текст: казахский}. Только для вошедших:
    тексты курсов не отдаются анонимно, как и сам /api/content. Браузер просит его, когда включён казахский."""
    me(request)
    return _kk_response(request, content_kk.bundle())

@app.get("/api/norms-kk")
def api_norms_kk(request: Request):
    """Официальные казахские тексты норм из «Әділет»: {"q": {цитата: текст}, "p": {цитата-фрагмент: весь пункт}}."""
    me(request)
    return _kk_response(request, content_kk.norms_bundle())

@app.post("/api/profile")
def profile(request: Request, data: dict = Body(...)):
    u = me(request)
    fields, params = [], []
    for k, col in [("full_name","full_name"),("phone","phone"),("department","department"),
                   ("qualification","qualification")]:
        if k in data:
            fields.append(f"{col}=%s"); params.append(data[k])
    if fields:
        params.append(u["id"])
        db.ex(f"UPDATE users SET {','.join(fields)} WHERE id=%s", params)
    if data.get("role_code") and data["role_code"] != u["role_code"]:
        role = db.q("SELECT id,code,can_manage_org FROM roles WHERE code=%s", (data["role_code"],), one=True)
        if role:
            db.ex("UPDATE users SET role_id=%s WHERE id=%s", (role["id"], u["id"]))
            logic.apply_role_assignments(u["id"], role["code"])
    return {"ok": True}

@app.get("/api/roles")
def api_roles():
    return db.q("SELECT code,title,can_manage_org FROM roles ORDER BY sort,title")

# ---------- контент ----------
@app.get("/api/content")
def content(request: Request):
    me(request)
    acts = {a["code"]: a for a in db.q("SELECT * FROM acts")}
    courses = db.q("SELECT * FROM courses WHERE status<>'архив' ORDER BY direction_code,step")
    shown = [c["code"] for c in courses]
    modules = db.q("SELECT * FROM modules WHERE course_code = ANY(%s) ORDER BY course_code,sort", (shown,))
    lessons = db.q("SELECT * FROM lessons WHERE course_code = ANY(%s) ORDER BY course_code,sort", (shown,))
    dirs = db.q("SELECT * FROM directions ORDER BY sort,title")
    cdir = {c["code"]: c["direction_code"] for c in courses}
    for d in dirs:
        ms = [m for m in modules if cdir.get(m["course_code"]) == d["code"]]
        d["total_modules"] = len(ms)
        d["published_count"] = sum(m["status"] == "опубликован" for m in ms)
    for m in modules:
        m["link"] = m["link_module"]
    vids = {r["lesson_code"]: r["url"] for r in db.q("SELECT lesson_code,url FROM video_slots")}
    cards = db.q("SELECT * FROM cards ORDER BY lesson_code,sort")
    mats = db.q("SELECT id,lesson_code,kind,title,url,required,sort FROM materials ORDER BY lesson_code,sort")
    by_lesson, m_by_lesson = {}, {}
    for c in cards:
        by_lesson.setdefault(c["lesson_code"], []).append(c)
    for m in mats:
        m_by_lesson.setdefault(m["lesson_code"], []).append(m)
    qcount = {r["lesson_code"]: r["n"] for r in
              db.q("SELECT lesson_code, count(*) AS n FROM questions WHERE NOT frozen GROUP BY lesson_code")}
    for l in lessons:
        l["cards"] = by_lesson.get(l["code"], [])
        l["materials"] = m_by_lesson.get(l["code"], [])
        l["questions"] = qcount.get(l["code"], 0)
        l["video"] = video.embed_url(vids[l["code"]]) if vids.get(l["code"]) else None
    exam = {e["course_code"]: e for e in db.q("SELECT * FROM exam_settings")}
    for c in courses:
        c["exam"] = exam.get(c["code"], {"q_count": 20, "time_min": 30, "pass_pct": 80, "max_attempts": 3})
    return {"acts": acts, "directions": dirs, "courses": courses, "modules": modules, "lessons": lessons,
            "video_placeholder": "/static/video-placeholder.svg",
            "scale": db.q("SELECT min_pct,title,passed FROM grading_scale ORDER BY min_pct DESC")}

@app.post("/api/lesson/{code}/read")
def lesson_read(code: str, request: Request):
    u = me(request)
    db.ex("""INSERT INTO lesson_progress(user_id,lesson_code) VALUES(%s,%s)
             ON CONFLICT (user_id,lesson_code) DO NOTHING""", (u["id"], code))
    return {"ok": True}

@app.get("/api/progress")
def progress(request: Request):
    u = me(request)
    att = db.q("""SELECT course_code, pct, passed, finished_at FROM attempts
                  WHERE user_id=%s AND finished_at IS NOT NULL ORDER BY finished_at""", (u["id"],))
    by_course = {}
    for a in att:
        by_course.setdefault(a["course_code"], []).append(
            {"pct": a["pct"], "passed": a["passed"], "at": a["finished_at"].isoformat()})
    ca = db.q("""SELECT course_code, lesson_code, errors, done FROM corrective_actions
                 WHERE user_id=%s AND done=FALSE""", (u["id"],))
    read = [r["lesson_code"] for r in db.q("SELECT lesson_code FROM lesson_progress WHERE user_id=%s", (u["id"],))]
    certs = db.q("SELECT course_code, code, pct, issued_at, valid_until FROM certificates WHERE user_id=%s AND NOT revoked", (u["id"],))
    favs = db.q("SELECT kind,ref FROM favorites WHERE user_id=%s", (u["id"],))
    assigns = db.q("SELECT course_code,kind,due_date FROM assignments WHERE user_id=%s", (u["id"],))
    return {"attempts": by_course, "corrective": ca, "read": read,
            "favorites": favs,
            "assignments": [{**a, "due_date": a["due_date"].isoformat() if a["due_date"] else None} for a in assigns],
            "certificates": [{**c, "issued_at": c["issued_at"].isoformat(),
                              "valid_until": c["valid_until"].isoformat()} for c in certs]}

# ---------- экзамен ----------
@app.post("/api/exam/start")
def exam_start(request: Request, data: dict = Body(...)):
    u = me(request)
    course = data.get("course")
    row = db.q("SELECT title, status FROM courses WHERE code=%s", (course,), one=True)
    if not row:
        raise HTTPException(404, "Курс не найден")
    why = logic.unavailable_reason(row)
    if why:
        raise HTTPException(409, why)
    cfg = logic.exam_cfg(course)
    pending = db.q("""SELECT count(*) AS n FROM corrective_actions
                      WHERE user_id=%s AND course_code=%s AND done=FALSE""", (u["id"], course), one=True)
    if pending["n"]:
        raise HTTPException(409, "Сначала отметьте выполненными корректирующие действия")
    passed_before = db.q("""SELECT 1 FROM attempts WHERE user_id=%s AND course_code=%s AND passed
                            LIMIT 1""", (u["id"], course), one=True)
    if not passed_before:
        used = db.q("""SELECT count(*) AS n FROM attempts WHERE user_id=%s AND course_code=%s
                       AND finished_at IS NOT NULL""", (u["id"], course), one=True)["n"]
        if used >= cfg["max_attempts"]:
            raise HTTPException(409, f"Использованы все попытки ({cfg['max_attempts']}). "
                                     "Дальнейший доступ открывает руководитель организации.")
    pool_q = db.q("""SELECT q.code FROM questions q JOIN lessons l ON l.code=q.lesson_code
                     WHERE l.course_code=%s AND NOT q.frozen""", (course,))
    if not pool_q:
        raise HTTPException(400, "В курсе нет доступных вопросов")
    codes = [x["code"] for x in pool_q]
    if cfg["shuffle_q"]:
        random.shuffle(codes)
    ticket = codes[:min(cfg["q_count"], len(codes))]
    a = db.q("INSERT INTO attempts(user_id,course_code,ticket) VALUES(%s,%s,%s) RETURNING id",
             (u["id"], course, json.dumps(ticket)), one=True)
    rows = db.q("""SELECT q.code,q.body,q.options,q.level,q.act_code,q.point,q.lesson_code
                   FROM questions q WHERE q.code = ANY(%s)""", (ticket,))
    order = {c: i for i, c in enumerate(ticket)}
    rows.sort(key=lambda r: order[r["code"]])
    out = []
    for r in rows:
        idx = list(range(len(r["options"])))
        if cfg["shuffle_o"]:
            random.shuffle(idx)
        out.append({"code": r["code"], "body": r["body"], "level": r["level"], "act": r["act_code"],
                    "point": r["point"], "lesson": r["lesson_code"],
                    "options": [r["options"][i] for i in idx], "map": idx})
    return {"attempt": a["id"], "questions": out, "cfg": cfg}

@app.post("/api/exam/answer")
def exam_answer(request: Request, data: dict = Body(...)):
    u = me(request)
    att = db.q("SELECT * FROM attempts WHERE id=%s AND user_id=%s", (data.get("attempt"), u["id"]), one=True)
    if not att or att["finished_at"]:
        raise HTTPException(400, "Попытка не найдена или уже завершена")
    qq = db.q("SELECT * FROM questions WHERE code=%s", (data.get("question"),), one=True)
    if not qq:
        raise HTTPException(404, "Вопрос не найден")
    chosen = data.get("chosen")
    is_right = (chosen == qq["correct"])
    db.ex("""INSERT INTO attempt_answers(attempt_id,question_code,chosen,is_right)
             VALUES(%s,%s,%s,%s) ON CONFLICT (attempt_id,question_code) DO NOTHING""",
          (att["id"], qq["code"], chosen, is_right))
    act = db.q("SELECT * FROM acts WHERE code=%s", (qq["act_code"],), one=True)
    return {"right": is_right, "correct": qq["correct"], "explain": qq["explain"],
            "act": act, "point": qq["point"]}

@app.post("/api/exam/finish")
def exam_finish(request: Request, data: dict = Body(...)):
    u = me(request)
    att = db.q("SELECT * FROM attempts WHERE id=%s AND user_id=%s", (data.get("attempt"), u["id"]), one=True)
    if not att:
        raise HTTPException(404, "Попытка не найдена")
    if att["finished_at"]:
        raise HTTPException(400, "Попытка уже завершена")
    cfg = logic.exam_cfg(att["course_code"])
    course = db.q("SELECT title FROM courses WHERE code=%s", (att["course_code"],), one=True)
    ticket = att["ticket"]
    answers = db.q("SELECT question_code,is_right FROM attempt_answers WHERE attempt_id=%s", (att["id"],))
    amap = {a["question_code"]: a["is_right"] for a in answers}
    total = len(ticket)
    right = sum(1 for c in ticket if amap.get(c))
    pct = round(right / total * 100) if total else 0
    passed = pct >= cfg["pass_pct"]
    grade, _ = logic.grade_title(pct)
    db.ex("""UPDATE attempts SET finished_at=now(), total=%s, correct_cnt=%s, pct=%s, passed=%s, by_time=%s
             WHERE id=%s""", (total, right, pct, passed, bool(data.get("by_time")), att["id"]))

    wrong_codes = [c for c in ticket if not amap.get(c)]
    wrong = db.q("""SELECT q.code,q.body,q.options,q.correct,q.explain,q.act_code,q.point,q.lesson_code
                    FROM questions q WHERE q.code = ANY(%s)""", (wrong_codes,)) if wrong_codes else []
    db.ex("DELETE FROM corrective_actions WHERE user_id=%s AND course_code=%s", (u["id"], att["course_code"]))
    if not passed and wrong:
        per = {}
        for w in wrong:
            per[w["lesson_code"]] = per.get(w["lesson_code"], 0) + 1
        for lesson, errs in per.items():
            db.ex("""INSERT INTO corrective_actions(user_id,course_code,attempt_id,lesson_code,errors)
                     VALUES(%s,%s,%s,%s,%s)""", (u["id"], att["course_code"], att["id"], lesson, errs))
    cert = None
    if passed:
        exists = db.q("""SELECT code FROM certificates WHERE user_id=%s AND course_code=%s AND NOT revoked""",
                      (u["id"], att["course_code"]), one=True)
        if exists:
            cert = exists["code"]
        else:
            code = cert_code(u["id"], att["course_code"])
            valid = dt.date.today() + dt.timedelta(days=30 * cfg["cert_months"])
            db.ex("""INSERT INTO certificates(user_id,course_code,code,pct,valid_until)
                     VALUES(%s,%s,%s,%s,%s)""", (u["id"], att["course_code"], code, pct, valid))
            cert = code
            logic.notify(u["id"], "certificate", f"Получен сертификат: {course['title']}",
                         f"Номер {code}, действителен до {valid:%d.%m.%Y}.", att["course_code"])
    prev = db.q("""SELECT pct FROM attempts WHERE user_id=%s AND course_code=%s AND finished_at IS NOT NULL
                   AND id<>%s ORDER BY finished_at DESC LIMIT 1""", (u["id"], att["course_code"], att["id"]), one=True)
    delta = (pct - prev["pct"]) if prev else None
    logic.notify(u["id"], "result", f"Результат теста: {course['title']}",
                 f"{pct}% — {grade}." + (f" Прирост {delta:+d} п.п." if delta is not None else ""),
                 att["course_code"])
    acts = {a["code"]: a for a in db.q("SELECT * FROM acts")}
    used = db.q("""SELECT count(*) AS n FROM attempts WHERE user_id=%s AND course_code=%s
                   AND finished_at IS NOT NULL""", (u["id"], att["course_code"]), one=True)["n"]
    return {"pct": pct, "right": right, "total": total, "passed": passed, "delta": delta,
            "grade": grade, "certificate": cert, "wrong": wrong, "acts": acts,
            "attempts_used": used, "attempts_max": cfg["max_attempts"], "pass_pct": cfg["pass_pct"]}

# ---------- тренажёр ----------
@app.post("/api/drill/start")
def drill_start(request: Request, data: dict = Body(...)):
    u = me(request)
    where, params = ["NOT q.frozen", "c.status='опубликован'"], []
    if data.get("direction"):
        where.append("c.direction_code=%s"); params.append(data["direction"])
    if data.get("course"):
        row = db.q("SELECT title, status FROM courses WHERE code=%s", (data["course"],), one=True)
        if not row:
            raise HTTPException(404, "Курс не найден")
        why = logic.unavailable_reason(row)
        if why:
            raise HTTPException(409, why)
        where.append("l.course_code=%s"); params.append(data["course"])
    if data.get("level"):
        where.append("q.level=%s"); params.append(int(data["level"]))
    sql = f"""SELECT q.code,q.body,q.options,q.level,q.act_code,q.point,q.lesson_code
              FROM questions q JOIN lessons l ON l.code=q.lesson_code
              JOIN courses c ON c.code=l.course_code WHERE {' AND '.join(where)}"""
    rows = db.q(sql, params)
    random.shuffle(rows)
    rows = rows[:int(data.get("count") or 10)]
    out = []
    for r in rows:
        idx = list(range(len(r["options"])))
        random.shuffle(idx)
        out.append({"code": r["code"], "body": r["body"], "level": r["level"], "act": r["act_code"],
                    "point": r["point"], "lesson": r["lesson_code"],
                    "options": [r["options"][i] for i in idx], "map": idx})
    run = None
    if out:   # тест сохраняется сразу: ответы пишутся по мере прохождения, результат виден в «Мои результаты»
        run = db.q("""INSERT INTO drill_runs(user_id,direction_code,course_code,level,total,ticket)
                      VALUES(%s,%s,%s,%s,%s,%s) RETURNING id""",
                   (u["id"], data.get("direction") or None, data.get("course") or None,
                    int(data["level"]) if data.get("level") else None, len(out),
                    json.dumps([x["code"] for x in out])), one=True)["id"]
    return {"questions": out, "run": run}

@app.post("/api/drill/check")
def drill_check(request: Request, data: dict = Body(...)):
    u = me(request)
    qq = db.q("SELECT * FROM questions WHERE code=%s", (data.get("question"),), one=True)
    if not qq:
        raise HTTPException(404, "Вопрос не найден")
    is_right = data.get("chosen") == qq["correct"]
    run_id = data.get("run")
    if isinstance(run_id, int):   # без run (старая вкладка браузера) проверка работает как раньше, но ответ не сохраняется
        run = db.q("SELECT id, finished_at, ticket FROM drill_runs WHERE id=%s AND user_id=%s",
                   (data["run"], u["id"]), one=True)
        if run and not run["finished_at"] and qq["code"] in run["ticket"]:
            db.ex("""INSERT INTO drill_answers(run_id,question_code,chosen,is_right)
                     VALUES(%s,%s,%s,%s) ON CONFLICT (run_id,question_code) DO NOTHING""",
                  (run["id"], qq["code"], data.get("chosen"), is_right))
    act = db.q("SELECT * FROM acts WHERE code=%s", (qq["act_code"],), one=True)
    return {"right": is_right, "correct": qq["correct"],
            "explain": qq["explain"], "act": act, "point": qq["point"]}

def _drill_delta(u_id, run):
    """Прирост к предыдущему завершённому тесту с теми же условиями (направление, курс, уровень)."""
    prev = db.q("""SELECT pct FROM drill_runs WHERE user_id=%s AND finished_at IS NOT NULL AND id<>%s
                   AND direction_code IS NOT DISTINCT FROM %s AND course_code IS NOT DISTINCT FROM %s
                   AND level IS NOT DISTINCT FROM %s ORDER BY finished_at DESC LIMIT 1""",
                (u_id, run["id"], run["direction_code"], run["course_code"], run["level"]), one=True)
    return (run["pct"] - prev["pct"]) if prev else None

@app.post("/api/drill/finish")
def drill_finish(request: Request, data: dict = Body(...)):
    u = me(request)
    run = db.q("SELECT * FROM drill_runs WHERE id=%s AND user_id=%s", (data.get("run"), u["id"]), one=True)
    if not run:
        raise HTTPException(404, "Тест не найден")
    if not run["finished_at"]:
        right = db.q("SELECT count(*) AS n FROM drill_answers WHERE run_id=%s AND is_right",
                     (run["id"],), one=True)["n"]
        total = run["total"]
        pct = round(right / total * 100) if total else 0
        db.ex("UPDATE drill_runs SET finished_at=now(), correct_cnt=%s, pct=%s WHERE id=%s",
              (right, pct, run["id"]))
        run = {**run, "correct_cnt": right, "pct": pct}
    return {"pct": run["pct"], "right": run["correct_cnt"], "total": run["total"],
            "delta": _drill_delta(u["id"], run)}

@app.get("/api/results")
def my_results(request: Request):
    """«Мои результаты»: история тестов (тренировки и экзамены) и точность ответов по темам."""
    u = me(request)
    dirs = {d["code"]: d["title"] for d in db.q("SELECT code,title FROM directions")}
    courses = {c["code"]: c["title"] for c in db.q("SELECT code,title FROM courses")}
    hist = []
    for r in db.q("""SELECT d.*, (SELECT count(*) FROM drill_answers x WHERE x.run_id=d.id) AS answered,
                            (SELECT count(*) FROM drill_answers x WHERE x.run_id=d.id AND x.is_right) AS right_now
                     FROM drill_runs d WHERE d.user_id=%s ORDER BY d.started_at""", (u["id"],)):
        if not r["finished_at"] and not r["answered"]:
            continue   # тест открыли и ничего не ответили — в историю не попадает
        fin = bool(r["finished_at"])
        hist.append({"kind": "drill", "id": r["id"], "at": (r["finished_at"] or r["started_at"]).isoformat(),
                     "scope": courses.get(r["course_code"]) or dirs.get(r["direction_code"]) or "Все направления",
                     "key": f"d|{r['direction_code']}|{r['course_code']}|{r['level']}",
                     "level": r["level"], "total": r["total"], "answered": r["answered"],
                     "right": r["correct_cnt"] if fin else r["right_now"],
                     "pct": r["pct"] if fin else None, "finished": fin, "passed": None})
    for a in db.q("""SELECT id, course_code, finished_at, total, correct_cnt, pct, passed FROM attempts
                     WHERE user_id=%s AND finished_at IS NOT NULL ORDER BY finished_at""", (u["id"],)):
        hist.append({"kind": "exam", "id": a["id"], "at": a["finished_at"].isoformat(),
                     "scope": courses.get(a["course_code"]) or a["course_code"], "key": f"e|{a['course_code']}",
                     "level": None, "total": a["total"], "answered": a["total"], "right": a["correct_cnt"],
                     "pct": a["pct"], "finished": True, "passed": a["passed"]})
    hist.sort(key=lambda h: h["at"])
    last = {}
    for h in hist:   # прирост к предыдущему завершённому тесту с теми же условиями
        h["delta"] = None
        if h["finished"]:
            if h["key"] in last:
                h["delta"] = h["pct"] - last[h["key"]]
            last[h["key"]] = h["pct"]
        del h["key"]
    hist.reverse()
    # точность по темам: ответы тренировок и завершённых экзаменов
    ans = db.q("""SELECT q.lesson_code, l.title AS lesson_title, l.course_code, s.is_right, s.at
                  FROM (SELECT x.question_code, x.is_right, x.answered_at AS at
                          FROM drill_answers x JOIN drill_runs d ON d.id=x.run_id WHERE d.user_id=%s
                        UNION ALL
                        SELECT x.question_code, x.is_right, x.answered_at
                          FROM attempt_answers x JOIN attempts a ON a.id=x.attempt_id
                         WHERE a.user_id=%s AND a.finished_at IS NOT NULL) s
                  JOIN questions q ON q.code=s.question_code JOIN lessons l ON l.code=q.lesson_code
                  ORDER BY s.at""", (u["id"], u["id"]))
    topics = {}
    for a in ans:
        t = topics.setdefault(a["lesson_code"], {"lesson": a["lesson_code"], "title": a["lesson_title"],
                              "course": courses.get(a["course_code"]) or a["course_code"], "n": 0, "right": 0, "tail": []})
        t["n"] += 1
        t["right"] += 1 if a["is_right"] else 0
        t["tail"].append(bool(a["is_right"]))
        t["at"] = a["at"].isoformat()
    topic_list = []
    for t in topics.values():
        tail = t.pop("tail")
        t["pct"] = round(t["right"] / t["n"] * 100)
        # динамика: последние 10 ответов против всех предыдущих (только когда есть что сравнивать)
        t["recent_pct"] = round(sum(tail[-10:]) / len(tail[-10:]) * 100) if len(tail) > 10 else None
        t["before_pct"] = round(sum(tail[:-10]) / len(tail[:-10]) * 100) if len(tail) > 10 else None
        topic_list.append(t)
    topic_list.sort(key=lambda t: (t["pct"], -t["n"]))
    fin = [h for h in hist if h["finished"]]
    return {"history": hist[:200], "topics": topic_list,
            "summary": {"tests": len(fin), "questions": len(ans),
                        "avg_pct": round(sum(h["pct"] for h in fin) / len(fin)) if fin else None}}

@app.post("/api/corrective/done")
def corrective_done(request: Request, data: dict = Body(...)):
    u = me(request)
    db.ex("""UPDATE corrective_actions SET done=TRUE
             WHERE user_id=%s AND course_code=%s AND lesson_code=%s""",
          (u["id"], data.get("course"), data.get("lesson")))
    return {"ok": True}

@app.post("/api/complaint")
def complaint(request: Request, data: dict = Body(...)):
    u = me(request)
    code = data.get("question")
    db.ex("INSERT INTO complaints(user_id,question_code) VALUES(%s,%s)", (u["id"], code))
    n = db.q("SELECT count(*) AS n FROM complaints WHERE question_code=%s", (code,), one=True)["n"]
    if n >= COMPLAINTS_TO_FREEZE:
        db.ex("UPDATE questions SET frozen=TRUE WHERE code=%s", (code,))
    return {"count": n, "frozen": n >= COMPLAINTS_TO_FREEZE, "threshold": COMPLAINTS_TO_FREEZE}

# ---------- проверка сертификата (раздел 9 ТЗ) ----------
def qr_svg(text, box=4):
    """QR-код в SVG без внешних зависимостей."""
    import qrcode
    qr = qrcode.QRCode(border=2, box_size=1)
    qr.add_data(text); qr.make(fit=True)
    m = qr.get_matrix()
    n = len(m)
    rects = []
    for y, row in enumerate(m):
        for x, v in enumerate(row):
            if v:
                rects.append(f'<rect x="{x*box}" y="{y*box}" width="{box}" height="{box}"/>')
    size = n * box
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" width="{size}" height="{size}">'
            f'<rect width="{size}" height="{size}" fill="#fff"/><g fill="#16232B">{"".join(rects)}</g></svg>')

@app.get("/qr/{code}.svg")
def qr(code: str, request: Request):
    url = str(request.base_url).rstrip("/") + "/verify/" + code
    try:
        return Response(qr_svg(url), media_type="image/svg+xml")
    except Exception:
        raise HTTPException(503, "Генерация QR недоступна")

@app.get("/verify/{code}", response_class=HTMLResponse)
def verify(code: str, request: Request):
    row = db.q("""SELECT ct.code, ct.pct, ct.issued_at, ct.valid_until, ct.revoked,
                         u.full_name, o.name AS org, c.title AS course, r.title AS role
                  FROM certificates ct JOIN users u ON u.id=ct.user_id
                  JOIN organizations o ON o.id=u.org_id
                  JOIN courses c ON c.code=ct.course_code
                  LEFT JOIN roles r ON r.id=u.role_id
                  WHERE ct.code=%s""", (code,), one=True)
    lang = verify_page.pick_lang(request.query_params.get("lang"), request.cookies.get("lang"),
                                 request.headers.get("accept-language"))
    page, status = verify_page.render(row, code, lang)
    return HTMLResponse(page, status, headers={"Vary": "Accept-Language, Cookie"})

app.mount("/static", StaticFiles(directory=STATIC), name="static")

@app.get("/healthz")
def healthz():
    return {"ok": True}

@app.get("/")
def index():
    """Главная страница. Версия app.js в ссылке меняется вместе с файлом, а сама страница
    не кэшируется: иначе браузер годами держит старый скрипт и не видит обновлений."""
    with open(os.path.join(STATIC, "index.html"), encoding="utf-8") as f:
        html = f.read()
    for js in ("app.js", "i18n.js", "i18n-titles.js"):   # i18n*.js — переводы интерфейса на казахский
        ver = int(os.path.getmtime(os.path.join(STATIC, js)))
        html = html.replace(f'src="/static/{js}"', f'src="/static/{js}?v={ver}"')
    return HTMLResponse(html, headers={"Cache-Control": "no-cache"})
