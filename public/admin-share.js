"use strict";

async function openSharedDashboard() {
  const status = document.getElementById("share-status");
  const key = location.hash.slice(1);
  if (!/^[a-f0-9]{64}$/.test(key)) {
    status.textContent = "افتح رابط المشاركة كامل عشان تدخل لوحة التحكم.";
    return;
  }
  history.replaceState(null,"",location.pathname);
  try {
    const response = await fetch("/api/admin/share",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({key}),
    });
    if (!response.ok) throw new Error("Shared dashboard access failed");
    location.reload();
  } catch {
    status.textContent = "الرابط غير صالح أو تعذّر فتحه. اطلب رابط لوحة التحكم من صاحب التطبيق.";
  }
}
openSharedDashboard();
