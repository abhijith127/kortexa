import type { Database as SqlDatabase, SqlJsStatic } from "sql.js";

export interface TableSchema {
  name: string;
  columns: string[];
}

export const starterQuery = `SELECT s.name, s.major, c.course_code, c.title, e.grade
FROM students AS s
JOIN enrollments AS e ON e.student_id = s.id
JOIN courses AS c ON c.id = e.course_id
ORDER BY s.name, c.course_code;`;

const sampleDatabase = `
PRAGMA foreign_keys = ON;
CREATE TABLE students (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  major TEXT NOT NULL,
  year INTEGER NOT NULL
);
CREATE TABLE courses (
  id INTEGER PRIMARY KEY,
  course_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  credits INTEGER NOT NULL
);
CREATE TABLE enrollments (
  student_id INTEGER NOT NULL REFERENCES students(id),
  course_id INTEGER NOT NULL REFERENCES courses(id),
  grade REAL NOT NULL,
  PRIMARY KEY (student_id, course_id)
);
INSERT INTO students (id, name, major, year) VALUES
  (1, 'Asha Rao', 'Computer Science', 2),
  (2, 'Dev Shah', 'Information Systems', 1),
  (3, 'Meera Iyer', 'Computer Science', 3),
  (4, 'Kabir Das', 'Electronics', 2),
  (5, 'Nina Bose', 'Information Systems', 3);
INSERT INTO courses (id, course_code, title, credits) VALUES
  (1, 'CS101', 'Programming Fundamentals', 4),
  (2, 'CS204', 'Data Structures', 3),
  (3, 'DB210', 'Database Systems', 3),
  (4, 'MA105', 'Discrete Mathematics', 4);
INSERT INTO enrollments (student_id, course_id, grade) VALUES
  (1, 1, 8.5), (1, 2, 9.0), (1, 3, 8.0),
  (2, 1, 7.5), (2, 3, 8.0),
  (3, 2, 9.5), (3, 3, 9.0), (3, 4, 8.5),
  (4, 1, 7.0), (4, 4, 8.0),
  (5, 2, 8.0), (5, 3, 9.5);
`;

export function createSampleDatabase(engine: SqlJsStatic): SqlDatabase {
  const database = new engine.Database();
  try {
    database.exec(sampleDatabase);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

export function readSchema(database: SqlDatabase): TableSchema[] {
  const tables = database.exec(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  )[0]?.values ?? [];

  return tables.flatMap(row => {
    const name = String(row[0]);
    const escapedName = name.replace(/"/g, '""');
    const columns = database.exec(`PRAGMA table_info("${escapedName}")`)[0]?.values ?? [];
    return [{
      name,
      columns: columns.map(column => String(column[1])),
    }];
  });
}
