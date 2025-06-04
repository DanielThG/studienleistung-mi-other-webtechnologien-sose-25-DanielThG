const express = require("express");
const path = require("path");
const dotenv = require("dotenv");
const { Pool } = require("pg");
//const session = require("express-session");

dotenv.config();
const PORT = process.env.PORT;
const app = express();

app.use(express.static("public"));
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "pug");
app.use(express.urlencoded({ extended: true }));
/*
app.use(session({
  secret: process.env.SESSION_SECRET || "geheimnis",
  resave: false,
  saveUninitialized: false
}));*/

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
/*
function requireLogin(req, res, next) {
  if(!req.session.userid) return res.redirect("/login");
  next();
}*/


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

/*
//Registrierung
app.get("/", (req, res) => {
  if(req.session.userid) return res.redirect("/dashboard");
  res.render("landing", { activePage: ""});
});

app.get("/register", (req, res) => res.render("register", {activePage:""}));
app.post("/register", async (req, res) => {
  const{username, password, birthday} = req.body;
  //TODO
  res.redirect("/login");
});

// Login
app.get("/login", (req, res) => res.render("login", { activePage: "" }));
app.post("/login", async (req, res) => {
  const { username, password } = req.body;
  // TODO: Zugangsdaten prüfen
  // Beispiel: const user = await pool.query(...);
  // if (user) req.session.userId = user.id;
  res.redirect("/dashboard");
});

// Logout
app.get("/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/"));
});
*/

// Dashboard: Alle Others inkl. Usernamen
//TODO requireLogin hinzufügen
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
