# مصاريف البيت

- `apps-script/`: التطبيق الحقيقي (Code.gs + Index.html) وخطوات التشغيل في [apps-script/SETUP.md](apps-script/SETUP.md).
- `app/`: نفس الواجهة في وضع تجربة ببيانات وهمية (للمعاينة والتطوير).
- `tools/build.py`: بعد أي تعديل في `app/style.css` أو `app/app.js` شغّله عشان يحدّث `apps-script/Index.html`.
- `index.html` (في الجذر): الداشبورد القديم، مش له علاقة بالتطبيق ده.
