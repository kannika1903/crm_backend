CREATE TABLE placement_profiles (
 id SERIAL PRIMARY KEY,
 enrolment_id INTEGER NOT NULL UNIQUE REFERENCES enrolments(id),
 skills TEXT NOT NULL DEFAULT '',
 resume_name TEXT NOT NULL DEFAULT '',
 resume_content BYTEA,
 project_url TEXT NOT NULL DEFAULT '',
 project_status TEXT NOT NULL DEFAULT 'Not submitted' CHECK(project_status IN ('Not submitted','Changes required','Approved')),
 assessment_score INTEGER CHECK(assessment_score BETWEEN 0 AND 100),
 assessment_result TEXT NOT NULL DEFAULT 'Pending' CHECK(assessment_result IN ('Pending','Passed','Needs improvement')),
 training_notes TEXT NOT NULL DEFAULT '',
 training_confirmed_by INTEGER REFERENCES users(id),
 training_confirmed_at TEXT,
 readiness TEXT NOT NULL DEFAULT 'Draft' CHECK(readiness IN ('Draft','Awaiting review','Changes required','Not ready','Ready for placement')),
 mock_result TEXT NOT NULL DEFAULT 'Not conducted' CHECK(mock_result IN ('Not conducted','Passed','Needs practice')),
 mock_link TEXT NOT NULL DEFAULT '',
 review_notes TEXT NOT NULL DEFAULT '',
 reviewed_by INTEGER REFERENCES users(id),
 ready_at TEXT,
 revision INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
 CHECK ((resume_content IS NULL AND resume_name='') OR (resume_content IS NOT NULL AND octet_length(resume_content) BETWEEN 1 AND 5242880 AND resume_name<>''))
);
CREATE TABLE placement_notifications (
 id SERIAL PRIMARY KEY,
 user_id INTEGER NOT NULL REFERENCES users(id),
 enrolment_id INTEGER NOT NULL REFERENCES enrolments(id),
 message TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
 read_at TEXT
);
CREATE INDEX placement_notifications_user_id_idx ON placement_notifications(user_id);
ALTER TABLE placement_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE placement_notifications ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION invalidate_placement_readiness() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF (NEW.progress<100 AND OLD.progress>=100) OR NEW.trainer_id IS DISTINCT FROM OLD.trainer_id OR
    (NEW.enrolment_status='Transferred' AND OLD.enrolment_status<>'Transferred') THEN
   UPDATE placement_profiles SET readiness='Not ready',ready_at=NULL,
     training_confirmed_at=NULL,training_confirmed_by=NULL,revision=revision+1,updated_at=CURRENT_TIMESTAMP::text
     WHERE enrolment_id=NEW.id;
   IF FOUND THEN
     INSERT INTO placement_notifications(user_id,enrolment_id,message)
       VALUES(NEW.student_id,NEW.id,'Your training or enrolment changed. Placement readiness needs a new review.');
   END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER enrolment_placement_readiness AFTER UPDATE OF progress,trainer_id,enrolment_status ON enrolments
FOR EACH ROW EXECUTE FUNCTION invalidate_placement_readiness();
REVOKE ALL ON FUNCTION invalidate_placement_readiness() FROM PUBLIC,anon,authenticated;
