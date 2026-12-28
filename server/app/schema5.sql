-- ЭТАП 8. История тестов раздела «Тестирование» (тренажёра): результаты сохраняются и видны в «Мои результаты».
-- Идемпотентна: применяется при каждом старте и в тестах.
-- Не связана с экзаменом по курсу (attempts): тренировка не влияет на статусы курсов и сертификаты.
CREATE TABLE IF NOT EXISTS drill_runs (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  direction_code TEXT,
  course_code TEXT,
  level INT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  total INT NOT NULL,               -- вопросов в тесте
  correct_cnt INT, pct INT,         -- заполняются при завершении
  ticket JSONB NOT NULL             -- список кодов вопросов теста
);
CREATE INDEX IF NOT EXISTS idx_drill_user ON drill_runs(user_id, started_at DESC);

-- question_code без внешнего ключа: при перезагрузке курсов ответы не должны пропадать
CREATE TABLE IF NOT EXISTS drill_answers (
  run_id BIGINT NOT NULL REFERENCES drill_runs(id) ON DELETE CASCADE,
  question_code TEXT NOT NULL,
  chosen INT, is_right BOOLEAN,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, question_code)
);
