# إعداد تطبيق مصاريف البيت (حوالي 15 دقيقة، مرة واحدة)

التطبيق مكوّن من جزأين:
- **الواجهة** (فولدر `app/`): مستضافة على GitHub Pages.
- **قاعدة البيانات** (Google Sheet + الملف `backend/Code.gs`).

لو `API_URL` في `config.js` فاضي، التطبيق بيشتغل في **وضع التجربة** ببيانات وهمية، وده مفيد عشان تجربه قبل الإعداد.

---

## 1) الـ Google Sheet والـ Apps Script
1. افتح [sheets.new](https://sheets.new) وسمّيه مثلاً "مصاريف البيت".
2. من القائمة: **Extensions ← Apps Script**.
3. امسح أي كود موجود، والصق محتوى `backend/Code.gs` كله، واضغط حفظ 💾.
4. من القائمة اللي فوق اختار الدالة **setup** واضغط **Run**. هيطلب صلاحيات: Review permissions ← اختار حسابك ← Advanced ← Go to … (unsafe) ← Allow. (الكلمة دي عادية لأن السكربت بتاعك إنت.)
5. ارجع للشيت. هتلاقي 3 تبويبات اتعملت: `Transactions` و `Maids` و `Config`.

## 2) Google Client ID (عشان تسجيل الدخول بجوجل)
1. ادخل [console.cloud.google.com](https://console.cloud.google.com) واعمل **New Project** (مثلاً household).
2. **APIs & Services ← OAuth consent screen** (أو "Google Auth Platform"):
   - User type: **External**، واكتب اسم التطبيق وإيميلك.
   - في **Audience / Test users** ضيف إيميلك وإيميل زوجتك.
3. **Credentials ← Create credentials ← OAuth client ID**:
   - Application type: **Web application**.
   - **Authorized JavaScript origins**: `https://amgadkhedrpt-cmd.github.io`
4. انسخ الـ **Client ID** (شكله `xxxx.apps.googleusercontent.com`).

## 3) املأ تبويب Config في الشيت
| key | value |
|---|---|
| HUSBAND_EMAIL | إيميلك (جيميل) |
| HUSBAND_NAME | اسمك زي ما تحب يظهر |
| WIFE_EMAIL | إيميل زوجتك |
| WIFE_NAME | اسمها |
| CLIENT_ID | الـ Client ID من الخطوة 2 |
| CATEGORIES | البنود مفصولة بفاصلة (تقدر تعدلها من التطبيق كمان) |

## 4) انشر الـ Apps Script كـ Web App
1. في Apps Script: **Deploy ← New deployment ← ⚙️ ← Web app**.
2. **Execute as: Me**، و **Who has access: Anyone**.
   (مش خطر: أي طلب من غير تسجيل دخول بإيميل من الاتنين بيترفض.)
3. **Deploy** ← انسخ **Web app URL** (بينتهي بـ `/exec`).

> ⚠️ لو عدّلت الكود بعد كده: Deploy ← Manage deployments ← ✏️ ← Version: **New version** ← Deploy. كده الرابط بيفضل زي ما هو.

## 5) حط القيمتين في `app/config.js`
```js
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/....../exec',
  CLIENT_ID: '....apps.googleusercontent.com'
};
```
(أو ابعتهم لي وأنا أحطهم وأرفعهم.)

## 6) شغّل GitHub Pages
Repo ← **Settings ← Pages** ← Source: **Deploy from a branch** ← Branch: `main` / `(root)` ← Save.

الرابط هيبقى: `https://amgadkhedrpt-cmd.github.io/Home-expenses-/app/`

## 7) ثبّته على الموبايلين
- **آيفون:** افتح الرابط من Safari ← زرار المشاركة ← "إضافة إلى الصفحة الرئيسية".
- **أندرويد:** Chrome ← ⋮ ← "تثبيت التطبيق".

أول مرة: سجّل دخول بجوجل، وبعدها اضبط **تاريخ آخر قبض** للشغالة الأولى من الكارت بتاعها.

---

### ملاحظات
- **الصلاحيات:** كل واحد يقدر يعدّل ويحذف حركاته هو بس. تسليم العهدة ومصاريفك المباشرة وقبض الشغالات بتسجلها إنت، ومصروفات البيت بتسجلها زوجتك.
- **"تحويل من حساب الزوج":** لما زوجتك تدفع حاجة بالتحويل من موبايلك، تختار الطريقة دي. المبلغ بيتحسب في مصاريف البيت، **ومش بيتخصم من عهدتها**.
- **المزامنة:** التطبيق بيحدّث البيانات كل 25 ثانية، ولما تفتحه، ولما تضغط زرار التحديث.
- **الجلسة:** بتفضل شغالة 6 شهور، وبعدها بيطلب تسجيل دخول تاني.
