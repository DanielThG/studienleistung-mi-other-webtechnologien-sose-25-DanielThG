const express = require("express");
const path = require("path");
const dotenv = require("dotenv");
const pg = require("pg");
const session = require("express-session");
const fileUpload  = require("express-fileupload");

dotenv.config();
const PORT = process.env.PORT;
const app = express();

app.use(express.static("public"));
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "pug");
app.use(express.urlencoded({ extended: true }));
app.use(fileUpload());
app.use(session({
  secret: process.env.SESSION_SECRET || "geheimnis",
  resave: false, //verhindert speichern jeder Session bei jeder Anfrage
  saveUninitialized: false //verhindert, dass leere Sessions gespeichert werden
}));

const dbConfig = {
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
};
const dbClient = new pg.Client(dbConfig);
dbClient.connect();

// Hilfsfunktion für Trends
function getTrends(textRows) {
  const hashtags = {};
  textRows.forEach(post => {
    const matches = post.text.match(/#\w+/g);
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

function requireLogin(req, res, next){
  if(!req.session.userid) return res.redirect("/login");//wenn nutzer nicht eingeloggt ist --> login seite
  next();                                                 //wenn schon eingeloggt --> weiter zur nächsten zeile im code
}
/*
function getTrends(textRows) {
  var hashtags = {}; //speicher für hashtags
  for (var i = 0; i < textRows.length; i++) {//geht alle posts durch
    var post = textRows[i];
    var matches = post.text.match(/#\w+/g);//sucht alle hashtags im text
    if (matches) {
      for (var j = 0; j < matches.length; j++) {//geht jeden hashtag durch und erhöht bei bekannten um 1, bei unbekannten wird der Wert auf 1 gesetzt
        var tag = matches[j];
        if (!hashtags[tag]) {
          hashtags[tag] = 1;
        } else {
          hashtags[tag]++;
        }
      }
    }
  }
  var trendsArr = [];//erstellt ein array mit alllen hashtags und deren zähler
  for (var tag in hashtags) {
    trendsArr.push({ hashtag: tag, count: hashtags[tag] });
  }
  for (var i = 0; i < trendsArr.length - 1; i++) {//sortiert das array nach der anzahl
    for (var j = i + 1; j < trendsArr.length; j++) {
      //Wenn das Element an pos j häufiger vorkomt als an pos i --> tausche beide(klassischer Ringtausch)
      if (trendsArr[j].count > trendsArr[i].count) {
        var tmp = trendsArr[i];
        trendsArr[i] = trendsArr[j];
        trendsArr[j] = tmp;
      }
    }
  }
  return trendsArr;
}*/


// Dashboard
app.get('/dashboard', requireLogin, async (req, res) => {
  const result = await dbClient.query(`
    SELECT o.text, o.created AS timestamp, u.name AS user, u.profile_pic AS avatar
    FROM others o
    JOIN users u ON o.user_id = u.user_id
    LEFT JOIN follows f ON o.user_id = f.followee AND f.follower = $1
    WHERE f.follower = $1 OR o.user_id = $1
    ORDER BY o.created DESC
  `, [req.session.userid]);
  const allOthers = await dbClient.query("SELECT text FROM others");
  const trends = getTrends(allOthers.rows);
  res.render('dashboard', {
    others: result.rows,
    trends,
    activePage: "dashboard",
    userIsLoggedIn: true
  });
});


// Nutzerübersicht
app.get('/users', requireLogin, async (req, res) => {
  //Holt alle NUtzer außer aktuellem, prüft ob gefolgt
  const usersResult = await dbClient.query(`
    SELECT user_id, name, profile_pic,
      EXISTS (
        SELECT 1 FROM follows
        WHERE follower = $1 AND followee = users.user_id
      ) AS is_followed
    FROM users
    WHERE user_id != $1
    ORDER BY name
  `, [req.session.userid]);
  //texte für trends
  const othersResult = await dbClient.query('SELECT text FROM others');
  const trends = getTrends(othersResult.rows);
  //rendert nutzerübersicht (passiert nach jedem app.get, erklärung hier reicht)
  res.render('users', {
    users: usersResult.rows,
    trends,
    activePage: "users",
    userIsLoggedIn: true
  });
});


// Landingpage
app.get("/", async (req, res) => {
  if (req.session.userid) return res.redirect("/dashboard");//falls eingeloggt --> dashboard
  //holt posts mit nutzerinfos
  const result = await dbClient.query(`
    SELECT o.text, o.created AS timestamp, u.name AS user, u.profile_pic AS avatar
    FROM others o
           JOIN users u ON o.user_id = u.user_id
    ORDER BY o.created DESC
  `);
  //vgl z.119
  res.render("landing", {
    others: result.rows,
    activePage: "",
    userIsLoggedIn: false
  });
});

//zeigt registrierungsformular an
app.get("/register", (req, res) => {
  res.render("register", { activePage: "register", error: null, form: {}, userIsLoggedIn: !!req.session.userid });
});

//sendet regist. formular ab
app.post("/register", async (req, res) => {
  const { username, password, birthday } = req.body;
  //prüfen ob alle felder ausgefüllt
  if (!username || !password || !birthday) {
    return res.render("register", {
      activePage: "register",
      error: "Bitte alle Felder ausfüllen.",
      form: req.body
    });
  }
  //prüft psw länge
  if (password.length < 6) {
    return res.render("register", {
      activePage: "register",
      error: "Passwort zu kurz (mind. 6 Zeichen).",
      form: req.body,
      userIsLoggedIn: !!req.session.userid// umwandlung zu echtem boolean wert
    });
  }
  //prüft nutzernamen länge
  const exists = await dbClient.query("SELECT 1 FROM users WHERE name = $1", [username]);
  if (exists.rowCount > 0) {
    return res.render("register", {
      activePage: "register",
      error: "Nutzername bereits vergeben.",
      form: req.body,
      userIsLoggedIn: !!req.session.userid // vgl oben
    });
  }
  //neuer nutzer angelegt
  await dbClient.query(
    "INSERT INTO users (name, password, birthday, created) VALUES ($1, $2, $3, NOW())",
    [username, password, birthday]
  );
  res.redirect("/login"); //zum login weiterleiten
});

// Login
app.get("/login", (req, res) =>{
  res.render("login", { activePage: "login", error: null, form: {}, userIsLoggedIn: !!req.session.userid });
})

//logint formular abschicken
app.post("/login", async (req, res) => {
  const{username, password} = req.body;
  //prüfen ob alle felder ausgefüllt
  if(!username || !password){
    return res.render("login", {
        activePage: "login",
        error: "Bitte alle Felder richtig ausfüllen.",
        form: req.body,
        userIsLoggedIn: false
        });
    }
  //sucht nutzer
    const result = await dbClient.query(
        "SELECT user_id, password FROM users WHERE name = $1",
        [username]//wird in den platzhalter eingesetzt
    );
  //prüft ob nutzer ex. u. psw stimmt
  if(result.rowCount === 0 || result.rows[0].password !== password){//=== macht einen exakten Vergleich(typ wird hierbei auch beachtet)
    return res.render("login",{
      activePage: "login",
      error: "Nutzername oder Passwort falsch.",
      form: {username},
      userIsLoggedIn: false
    });
  }
  req.session.userid = result.rows[0].user_id; //speichert die user_id in der session
  res.redirect("/dashboard");
});

// Hilfsfunktion für Profil-Daten
async function getProfileData(userId) {
  //holt nutzerinfos fürs profil
  const userResult = await dbClient.query(
    'SELECT name, birthday, profile_pic, bio_text, created FROM users WHERE user_id = $1',
    [userId]
  );
  if (userResult.rowCount === 0) return null;
  const user = userResult.rows[0];
  //alle posts d. nutzer
  const userOthersResult = await dbClient.query(
    "SELECT text, created FROM others WHERE user_id = $1 ORDER BY created DESC",
    [userId]
  );
  const userOthers = userOthersResult.rows;
  //anz follower
  const followerCountResult = await dbClient.query(
    'SELECT COUNT(*) FROM follows WHERE followee = $1',
    [userId]
  );
  //anz following
  const followingCountResult = await dbClient.query(
    'SELECT COUNT(*) FROM follows WHERE follower = $1',
    [userId]
  );
  const followerCount = parseInt(followerCountResult.rows[0].count, 10);
  const followingCount = parseInt(followingCountResult.rows[0].count, 10);
  //gibt profildaten zurück
  return { user, userOthers, followerCount, followingCount };
}

//profile (nur mit login sichtbar)
app.get('/profile', requireLogin, async (req, res) => {
    const profileData = await getProfileData(req.session.userid);
    if (!profileData) return res.redirect('/dashboard');
    //holt trends
    const othersResult = await dbClient.query('SELECT text FROM others');
    const trends = getTrends(othersResult.rows);
    //rendert profilseite
    res.render('profile', {
        ...profileData,
        trends,
        activePage: "profile",
        userIsLoggedIn: true,
        isOwnProfile: true //-> nur eig. bild ändern
    });
})

// Logout -> beendet session -> redirect auf startseite
app.get("/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/"));
});

//zeigt formular für neuen post an
app.get("/othern", requireLogin, async (req, res) => {
  res.render("othern", {
    activePage: "othern",
    userIsLoggedIn: true,
  });
});

//profilseite eines anderen users anzeigen
app.get('/users/:id', requireLogin, async (req, res) => {
    const profileData = await getProfileData(req.params.id);
    if (!profileData) return res.redirect('/users'); //falls user nicht ex.
    //holt trends
    const othersResult = await dbClient.query('SELECT text FROM others');
    const trends = getTrends(othersResult.rows);
    //rendert profilseite
    res.render('profile', {
        ...profileData,
        trends,
        activePage: "users",
        userIsLoggedIn: true,
        isOwnProfile: req.session.userid === req.params.id //prüft ob eigenes Profil
    });
});;

//absenden von "other"
app.post("/othern", requireLogin, async (req, res) => {
  const{otherText} = req.body;
  //prüft ob textfeld ausgefüllt
  if(!otherText || !otherText.trim()){//trim stellt sicher das kein leerer text aus leerzeichen abgeschickt wird
   return res.render("othern",{
     activePage: "othern",
     userIsLoggedIn: true,
     error: "Bitte einen Text eingeben."
   }) ;
  }
  //speichert neuen other in dat.
  await dbClient.query(
      "INSERT INTO others (user_id, text, created) VALUES ($1,$2, NOW())",
      [req.session.userid, otherText.trim()]
  );
  res.redirect("/dashboard");
});

app.listen(PORT, function() {
  console.log(`OTHer running and listening on port ${PORT}`);
});

/*
//nutzer folgen
app.post('/follow/:id', requireLogin, async (req, res) => {
  await dbClient.query(
      //fügt neu follow ein wenn noch nicht ex.
    'INSERT INTO follows (follower, followee) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [req.session.userid, req.params.id]
  );
  //redirect nach follow
  res.redirect('/users');
});
*/

/*
//nutzer entfolgen
app.post('/unfollow/:id', requireLogin, async (req, res) => {
  await dbClient.query(
      //entfernt follower und followee aus dat.
    'DELETE FROM follows WHERE follower = $1 AND followee = $2',
    [req.session.userid, req.params.id]
  );
  res.redirect('/users');
});
*/

//Nutzersuche
app.get('/search', requireLogin, async (req, res) => {
  const query = req.query.q;
  if (!query) return res.redirect('/users');//falls nichts eingegeben wurde
  const values = [`%${query}%`, req.session.userid];
  //suche nutzer per name
  const usersResult = await dbClient.query(`
    SELECT user_id, name, profile_pic,
      EXISTS (
        SELECT 1 FROM follows
        WHERE follower = $2 AND followee = users.user_id
      ) AS is_followed
    FROM users
    WHERE name ILIKE $1 AND user_id != $2
    ORDER BY name
  `, values);
  //holt trends
  const othersResult = await dbClient.query('SELECT text FROM others');
  const trends = getTrends(othersResult.rows);
  //render...
  res.render('search', {
    users: usersResult.rows,
    trends,
    searchQuery: query,
    activePage: "users",
    userIsLoggedIn: true
  });
});

//für datei uploads (profilbilder)
const fs = require("fs");
const uploadDir = path.join(__dirname,'public', 'img', 'users');

//prof.bild upload + save
app.post('/profile/pic', requireLogin, async (req, res) => {
  //prüft ob datei vorhanden
  if (!req.files || !req.files.profile_pic) return res.redirect('/profile');
  const file = req.files.profile_pic;
  // Nur PNG/JPG erlauben
  if (!['image/png', 'image/jpeg'].includes(file.mimetype)) return res.redirect('/profile');
  const ext = file.mimetype === 'image/png' ? 'png' : 'jpg';
  const filename = `${req.session.userid}.${ext}`; //-> userID.jpg/png
  await file.mv(path.join(uploadDir, filename)); //save dat. in folder
  //update prof.bild in datenbank
  await dbClient.query('UPDATE users SET profile_pic = $1 WHERE user_id = $2', [filename.replace(/\..+$/, ''), req.session.userid]);
  res.redirect('/profile');
});

//follow (ohne neu laden der Seite)
app.post('/follow/:id', requireLogin, async (req, res) => {
  await dbClient.query(
    'INSERT INTO follows (follower, followee) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [req.session.userid, req.params.id]
  );
  res.json({ success: true });
});

//unfollow (ohne neu laden der Seite)
app.post('/unfollow/:id', requireLogin, async (req, res) => {
  await dbClient.query(
    'DELETE FROM follows WHERE follower = $1 AND followee = $2',
    [req.session.userid, req.params.id] //params greift auf URL Param :id zzu
  );
  res.json({ success: true });
});
