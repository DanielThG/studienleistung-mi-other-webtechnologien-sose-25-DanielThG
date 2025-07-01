console.log("main.js geladen");

document.addEventListener('DOMContentLoaded', () => {
    //sucht alle button mit klasse ".follow-btn"
    document.querySelectorAll('.follow-btn').forEach(btn => {
        //fügt button click event listener hinzu
        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            //liest userid us data in button aus
            const userId = btn.dataset.userid;
            //prüft button satus
            const isFollowed = btn.classList.contains('following');
            //setzt url ob follow oder unfollow
            const url = isFollowed ? `/unfollow/${userId}` : `/follow/${userId}`;
            //sendet Post anfrage an url von oben
            const res = await fetch(url, { method: 'POST' });
            if (res.ok) {
                //button wechselt status
                btn.classList.toggle('following');
                if (isFollowed) {
                    //entfolgt --> Button-Design und Text anpassen
                    btn.classList.remove('btn-outline-secondary');
                    btn.classList.add('btn-primary');
                    btn.textContent = 'Folgen';
                } else {
                    //folgt --> Button-Design und Text anpassen
                    btn.classList.remove('btn-primary');
                    btn.classList.add('btn-outline-secondary');
                    btn.textContent = 'Entfolgen';
                }
            }
        });
    });
});
