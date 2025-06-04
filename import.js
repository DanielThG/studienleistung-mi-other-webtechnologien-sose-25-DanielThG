const fs = require("fs");
const parse = require("csv-parse");
const { Client } = require("pg");
require("dotenv").config();

const client = new Client({
  connectionString: process.env.DATABASE_URL
});

async function importUsers() {
  const parser = fs.createReadStream("users.csv").pipe(parse.parse());
  for await (const record of parser) {
    await client.query(
      `INSERT INTO users (user_id, name, password, birthday, profile_pic, bio_text, created)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id) DO NOTHING`,
      [record[0], record[1], record[2], record[3], record[4], record[5], record[6]]
    );
  }
}

async function importOthers() {
  const parser = fs.createReadStream("others.csv").pipe(parse.parse());
  for await (const record of parser) {
    await client.query(
      `INSERT INTO others (post_id, user_id, text, created)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (post_id) DO NOTHING`,
      [record[0], record[1], record[2], record[3]]
    );
  }
}

(async () => {
  await client.connect();
  await importUsers();
  await importOthers();
  await client.end();
  console.log("Import abgeschlossen.");
})();