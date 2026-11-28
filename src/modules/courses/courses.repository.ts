import { db } from '../../database/db.js';

export function insertCourse(...values: unknown[]) {
    return db.execute('INSERT INTO courses (name,category,duration,fee,gst_rate) VALUES (?,?,?,?,?)', ...values);
}

export function findCourse(...values: unknown[]) {
    return db.get('SELECT * FROM courses WHERE id=?', ...values);
}

export function updateCourse(...values: unknown[]) {
    return db.execute('UPDATE courses SET name=?,category=?,duration=?,fee=?,gst_rate=? WHERE id=?', ...values);
}
