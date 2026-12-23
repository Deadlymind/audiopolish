"use client";
// The button that changes between the two designs of this app: see arrive.tsx for how that works.
import { SwatchBook } from "lucide-react";
import type { MouseEvent } from "react";
import { useLocale } from "../use-locale";
import { type Design, showChange } from "./arrive";
import "./design.css";

type Words = Record<string, string>;

const names: Record<Design, Words> = {
  new: {
    en: "New design",
    fr: "Nouveau design",
    ar: "التصميم الجديد",
    tr: "Yeni tasarım",
    es: "Diseño nuevo",
    de: "Neues Design",
    it: "Nuovo design",
    pt: "Novo design",
    nl: "Nieuw ontwerp",
    pl: "Nowy wygląd",
    ru: "Новый дизайн",
    uk: "Новий дизайн",
    hi: "नया डिज़ाइन",
    bn: "নতুন ডিজাইন",
    id: "Desain baru",
    vi: "Giao diện mới",
    ja: "新しいデザイン",
    ko: "새 디자인",
    zh: "新版设计",
    ur: "نیا ڈیزائن",
  },
  classic: {
    en: "Classic design",
    fr: "Design classique",
    ar: "التصميم الكلاسيكي",
    tr: "Klasik tasarım",
    es: "Diseño clásico",
    de: "Klassisches Design",
    it: "Design classico",
    pt: "Design clássico",
    nl: "Klassiek ontwerp",
    pl: "Klasyczny wygląd",
    ru: "Классический дизайн",
    uk: "Класичний дизайн",
    hi: "क्लासिक डिज़ाइन",
    bn: "ক্লাসিক ডিজাইন",
    id: "Desain klasik",
    vi: "Giao diện cổ điển",
    ja: "クラシックデザイン",
    ko: "클래식 디자인",
    zh: "经典设计",
    ur: "کلاسک ڈیزائن",
  },
};

const note: Words = {
  en: "If you change the design with the button at the top, a cookie remembers your choice for a year, in all Loadout apps. It holds nothing else, and changing back deletes it.",
  fr: "Si vous changez de design avec le bouton en haut de la page, un cookie retient votre choix pendant un an, dans toutes les applis Loadout. Il ne contient rien d’autre, et revenir en arrière le supprime.",
  ar: "إذا غيّرت التصميم بالزر الموجود في أعلى الصفحة، يحتفظ ملف تعريف ارتباط باختيارك لمدة عام في جميع تطبيقات Loadout. لا يحتوي على أي شيء آخر، والعودة إلى التصميم السابق تحذفه.",
  tr: "Tasarımı üstteki düğmeyle değiştirirseniz bir çerez, seçiminizi tüm Loadout uygulamalarında bir yıl boyunca hatırlar. Başka hiçbir şey içermez; eski tasarıma dönünce silinir.",
  es: "Si cambias el diseño con el botón de arriba, una cookie recuerda tu elección durante un año en todas las aplicaciones de Loadout. No guarda nada más, y al volver al diseño anterior se borra.",
  de: "Wenn das Design über den Knopf oben gewechselt wird, merkt sich ein Cookie die Wahl ein Jahr lang, in allen Loadout-Apps. Es enthält sonst nichts, und beim Zurückwechseln wird es gelöscht.",
  it: "Se cambi il design con il pulsante in alto, un cookie ricorda la tua scelta per un anno in tutte le app Loadout. Non contiene altro e viene eliminato quando torni al design precedente.",
  pt: "Se você mudar o design com o botão no topo, um cookie lembra a sua escolha por um ano em todos os aplicativos Loadout. Ele não guarda mais nada e é apagado quando você volta ao design anterior.",
  nl: "Als je het ontwerp wijzigt met de knop bovenaan, onthoudt een cookie je keuze een jaar lang in alle Loadout-apps. Er staat verder niets in, en als je terugwisselt wordt het verwijderd.",
  pl: "Jeśli zmienisz wygląd przyciskiem u góry strony, plik cookie zapamięta ten wybór na rok we wszystkich aplikacjach Loadout. Nie zawiera niczego więcej, a powrót do poprzedniego wyglądu go usuwa.",
  ru: "Если сменить дизайн кнопкой вверху страницы, файл cookie запомнит выбор на год во всех приложениях Loadout. Больше в нём ничего нет, а при возврате к прежнему дизайну он удаляется.",
  uk: "Якщо змінити дизайн кнопкою вгорі сторінки, файл cookie запам’ятає вибір на рік у всіх застосунках Loadout. Більше в ньому нічого немає, а після повернення до попереднього дизайну він видаляється.",
  hi: "अगर आप ऊपर दिए बटन से डिज़ाइन बदलते हैं, तो एक कुकी आपकी पसंद को एक साल तक सभी Loadout ऐप में याद रखती है। इसमें और कुछ नहीं होता, और वापस बदलने पर यह हट जाती है।",
  bn: "উপরের বোতাম দিয়ে ডিজাইন বদলালে একটি কুকি আপনার পছন্দ এক বছর ধরে সব Loadout অ্যাপে মনে রাখে। এতে আর কিছু থাকে না, আর আগের ডিজাইনে ফিরে গেলে এটি মুছে যায়।",
  id: "Jika Anda mengganti desain dengan tombol di bagian atas, sebuah cookie mengingat pilihan Anda selama setahun di semua aplikasi Loadout. Isinya hanya itu, dan cookie dihapus saat Anda kembali ke desain sebelumnya.",
  vi: "Nếu bạn đổi giao diện bằng nút ở đầu trang, một cookie sẽ ghi nhớ lựa chọn của bạn trong một năm, ở mọi ứng dụng Loadout. Cookie không chứa gì khác và sẽ bị xóa khi bạn đổi lại.",
  ja: "ページ上部のボタンでデザインを切り替えると、その選択を Cookie が1年間、すべての Loadout アプリで記憶します。ほかの情報は含まれず、元のデザインに戻すと削除されます。",
  ko: "상단의 버튼으로 디자인을 바꾸면 쿠키가 그 선택을 모든 Loadout 앱에서 1년 동안 기억합니다. 다른 정보는 담기지 않으며, 원래 디자인으로 돌아가면 삭제됩니다.",
  zh: "如果您用页面顶部的按钮更换设计，一个 Cookie 会在所有 Loadout 应用中记住您的选择，为期一年。它不包含任何其他内容，换回原来的设计时会被删除。",
  ur: "اگر آپ اوپر موجود بٹن سے ڈیزائن بدلیں تو ایک کوکی آپ کا انتخاب ایک سال تک تمام Loadout ایپس میں یاد رکھتی ہے۔ اس میں اور کچھ نہیں ہوتا، اور پرانے ڈیزائن پر واپس جانے سے یہ حذف ہو جاتی ہے۔",
};

const addressIn = (design: Design): string => (design === "new" ? "new-kept" : "classic");

/** Opens this page in the other design. The server sets the cookie, so somebody who stays on the page after all has changed nothing. */
function change(event: MouseEvent<HTMLAnchorElement>, to: Design): void {
  const address = new URL(location.href);
  address.searchParams.set("look", addressIn(to));
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || window.loadoutOpenWork) {
    // A tab of its own, on the same page. What is open here stays open.
    event.currentTarget.href = address.href;
    if (window.loadoutOpenWork) event.currentTarget.target = "_blank";
    return;
  }
  event.preventDefault();
  const style = document.createElement("style");
  style.textContent = showChange;
  document.head.append(style);
  // Somebody may be asked whether to leave the page, and stay.
  setTimeout(() => style.remove(), 8000);
  // The classic design stores the last words up to half a second after they were typed.
  const wait = Math.max(0, 1000 - (Date.now() - (window.loadoutTouched ?? 0)));
  const go = () => {
    window.scrollTo(0, 0);
    location.replace(address.href);
  };
  if (wait) setTimeout(go, wait);
  else go();
}

/**
 * `here` is the design this button is part of. `row` is for a list of pages, such as the menu on a phone.
 * It is a link, so that it also works in the moment before the page is awake.
 */
export function DesignSwitch({ here, row = false, className = "" }: { here: Design; row?: boolean; className?: string }) {
  const to = here === "new" ? "classic" : "new";
  const name = names[to][useLocale()] ?? names[to].en;
  return (
    <a href={`?look=${addressIn(to)}`} rel="nofollow" translate="no" data-design={to} data-user-content="" className={`${row ? "ld-design-row" : "ld-lang ld-design"} ${className}`} aria-label={name} title={row ? undefined : name} onClick={(event) => change(event, to)}>
      <SwatchBook aria-hidden="true" size={row ? 22 : 17} />
      <span>{name}</span>
    </a>
  );
}

/** For the privacy page: the one cookie there is. */
export function DesignNote({ className }: { className?: string }) {
  return (
    <p className={className} data-user-content="">
      {note[useLocale()] ?? note.en}
    </p>
  );
}
