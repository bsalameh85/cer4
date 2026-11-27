// نفس رابط تطبيق الويب المستخدم في script.js
const API_URL = "https://script.google.com/macros/s/AKfycbzpWxYmU3ud0cafO0vcbfhs0S0B8JO5BsiGwTLb8JvY7LGLodzjF4a70ZLTSd7ZZjvK/exec";
const MAX_MB = 8;

const $ = (id) => document.getElementById(id);
let password = sessionStorage.getItem("adm_pw") || "";
let items = [];

function show(el, text, good) {
  el.textContent = text; el.hidden = !text;
  el.classList.toggle("good", !!good);
}

async function api(action, data = {}) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ password, action, ...data })
  });
  return res.json();
}

const digits = (v) =>
  v.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
   .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
   .replace(/\D/g, "");

/* ---------- الدخول ---------- */
function showPanel(on) {
  $("login").hidden = on; $("panel").hidden = !on; $("logout").hidden = !on;
}

async function enter(pw) {
  password = pw;
  try {
    const r = await api("list");
    if (!r.ok) { password = ""; sessionStorage.removeItem("adm_pw"); showPanel(false); return r.error; }
    sessionStorage.setItem("adm_pw", pw);
    items = r.items; render(); showPanel(true);
    return "";
  } catch (e) { return "تعذر الاتصال بالخادم."; }
}

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter; btn.disabled = true;
  show($("loginMsg"), await enter($("pw").value));
  btn.disabled = false;
});
$("logout").addEventListener("click", () => {
  password = ""; sessionStorage.removeItem("adm_pw"); $("pw").value = ""; showPanel(false);
});
if (password) enter(password);

/* ---------- القائمة ---------- */
function render() {
  const q = $("q").value.trim().toLowerCase();
  const list = items.filter((i) => !q || i.name.toLowerCase().includes(q) || i.id.includes(q));
  $("count").textContent = items.length;
  $("empty").hidden = list.length > 0;
  const tb = $("rows"); tb.textContent = "";
  list.forEach((i) => {
    const tr = document.createElement("tr");
    [i.name, i.id, i.course, i.date].forEach((v, n) => {
      const td = document.createElement("td"); td.textContent = v || "";
      if (n === 1 || n === 3) td.className = "ltr";
      tr.appendChild(td);
    });
    const td = document.createElement("td");
    const b = document.createElement("button");
    b.className = "del"; b.textContent = "حذف";
    b.onclick = () => remove(i);
    td.appendChild(b); tr.appendChild(td); tb.appendChild(tr);
  });
}
$("q").addEventListener("input", render);

async function remove(i) {
  if (!confirm(`حذف شهادة «${i.name}»؟ سيُنقل الملف إلى سلة Drive.`)) return;
  const r = await api("delete", { id: i.id });
  if (!r.ok) return alert(r.error);
  items = items.filter((x) => x.id !== i.id); render();
}

/* ---------- الرفع ---------- */
const fileInput = $("aFile"), drop = $("drop");
function fileChosen() {
  const f = fileInput.files[0];
  drop.classList.toggle("has", !!f);
  $("dropText").textContent = f ? f.name : "اختر ملف الشهادة PDF أو اسحبه هنا";
}
fileInput.addEventListener("change", fileChosen);
["dragover", "dragenter"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove("over")));
drop.addEventListener("drop", (e) => { e.preventDefault(); if (e.dataTransfer.files[0]) { fileInput.files = e.dataTransfer.files; fileChosen(); } });
$("aId").addEventListener("input", (e) => { e.target.value = digits(e.target.value); });

const toBase64 = (file) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1]);
  r.onerror = () => rej(new Error("read"));
  r.readAsDataURL(file);
});

$("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("addMsg"), btn = $("addBtn"), f = fileInput.files[0];
  show(msg, "");
  if (!f) return show(msg, "اختر ملف الشهادة.");
  if (f.type !== "application/pdf") return show(msg, "الملف يجب أن يكون PDF.");
  if (f.size > MAX_MB * 1024 * 1024) return show(msg, `حجم الملف أكبر من ${MAX_MB} ميغابايت.`);

  btn.disabled = true; btn.textContent = "جارٍ الرفع...";
  try {
    const r = await api("add", {
      name: $("aName").value.trim(), id: $("aId").value,
      course: $("aCourse").value.trim(), file: await toBase64(f)
    });
    if (!r.ok) return show(msg, r.error);
    show(msg, r.replaced ? "تم استبدال الشهادة السابقة بهذه الهوية." : "تم رفع الشهادة وحفظها في Drive.", true);
    $("addForm").reset(); fileChosen();
    const l = await api("list"); if (l.ok) { items = l.items; render(); }
  } catch (err) {
    show(msg, "تعذر الاتصال بالخادم. حاول مرة أخرى.");
  } finally {
    btn.disabled = false; btn.textContent = "رفع الشهادة";
  }
});
