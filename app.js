const express = require("express");
const path = require("path");
const dotenv = require("dotenv");
const { Pool } = require("pg");

dotenv.config();
const PORT = process.env.PORT;
const app = express();

app.use(express.static("public"));
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "pug");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Hilfsfunktion für Trends
function getTrends(textRows) {
  const hashtags = {};
  textRows.forEach(post => {
    const matches = post.text.match(/#\w+/g); // /# = sucht zeichen #, \w+ = eine/mehrere Wortzeichen, /g = global flag
    if (matches) {
      matches.forEach(tag => {
        hashtags[tag] = (hashtags[tag] || 0) + 1;
      });
    }
  });
  return Object.entries(hashtags)
    .sort((a, b) => b[1] - a[1])
    .map(([hashtag, count]) => ({ hashtag, count }));
}

// Dashboard: Alle Others inkl. Usernamen
app.get('/dashboard', async (req, res) => {
  const result = await pool.query(`
    SELECT o.text, o.created AS timestamp, u.name AS user, u.profile_pic AS avatar
    FROM others o
    JOIN users u ON o.user_id = u.user_id
    ORDER BY o.created DESC
  `);
  const allOthers = await pool.query("SELECT text FROM others");
  const trends = getTrends(allOthers.rows);
  res.render('dashboard', { others: result.rows, trends, activePage: "dashboard" });
});

// Nutzerübersicht
app.get('/users', async (req, res) => {
  const usersResult = await pool.query('SELECT * FROM users ORDER BY name');
  const othersResult = await pool.query('SELECT text FROM others');
  const trends = getTrends(othersResult.rows);
  res.render('users', { users: usersResult.rows, trends, activePage: "users" });
});

app.listen(PORT, function() {
  console.log(`OTHer running and listening on port ${PORT}`);
});