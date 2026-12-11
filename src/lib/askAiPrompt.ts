// ==============================================================================
// المنصة التعليمية الموحدة — مولّد برومبت «اسأل AI» الجاهز (Ask AI Prompt Builder)
// Packs Subject Metadata + System Instructions + Full Slide/Lecture/Question MD
// Western Latin digits (0-9) · Zero Emojis
// ==============================================================================

import type { Lecture, SlideItem, SubjectMeta, UnifiedQuestion } from "../types";

export type AskAiContext =
  | {
      kind: "slide";
      slide: SlideItem;
      lecture?: Lecture | null;
      lectureSlides?: SlideItem[];
    }
  | {
      kind: "lecture";
      lecture: Lecture;
      lectureSlides: SlideItem[];
    }
  | {
      kind: "question";
      question: UnifiedQuestion;
      linkedSlide?: SlideItem | null;
    };

export interface AskAiGoalPreset {
  id: string;
  label: string;
  instruction: string;
}

export const ASK_AI_GOALS: AskAiGoalPreset[] = [
  {
    id: "explain",
    label: "اشرح ببساطة",
    instruction: "اشرح لي هذا المحتوى ببساطة وخطوة بخطوة مع ربط الأفكار وتوضيح الفكرة الجوهرية."
  },
  {
    id: "exam",
    label: "أهم نقاط الامتحان",
    instruction: "لخّص أهم النقاط الحتمية للامتحان مع التنبيه على الفخاخ والأسئلة المتوقعة من هذا المحتوى."
  },
  {
    id: "quiz",
    label: "اختبرني MCQ",
    instruction: "اختبرني بـ 5 أسئلة اختيار من متعدد وصح/خطأ من هذا المحتوى فقط (انتظر إجابتي أولاً ثم صحّح وعلّل)."
  },
  {
    id: "terms",
    label: "المصطلحات والمعادلات",
    instruction: "فسّر جميع المصطلحات الإنجليزية والرموز والمعادلات الواردة بدقة مع المعنى العلمي لكل منها."
  },
  {
    id: "example",
    label: "أمثلة وتطبيق",
    instruction: "أعطني مثالاً عملياً محلولاً خطوة بخطوة يثبت فهم هذا المفهوم ويربطه بأسئلة الامتحان."
  }
];

export interface BuiltAskAiPrompt {
  systemHeader: string;
  embeddedContent: string;
  closingInstruction: string;
  fullPrompt: string;
  contentLabel: string;
  contentTag: string;
  contentCharCount: number;
  slideCount: number;
}

function cleanBlock(text?: string | null): string {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .trim();
}

export function formatSlideAsMarkdown(slide: SlideItem, isBook: boolean, includeNotes = true): string {
  const unit = isBook ? "Page" : "Slide";
  const lines: string[] = [];
  const headingTitle = cleanBlock(slide.title) ? ` — ${cleanBlock(slide.title)}` : "";
  lines.push(`### ${unit} ${slide.slide_num} (${slide.ref})${headingTitle}`);

  const md = cleanBlock(slide.content_md);
  const en = cleanBlock(slide.content_en);
  const ar = cleanBlock(slide.content_ar);
  const notes = cleanBlock(slide.notes_ar);

  if (md) {
    lines.push(md);
  } else if (en) {
    lines.push(en);
  }

  if (ar && ar !== md && ar !== en) {
    lines.push("");
    lines.push("**الترجمة العربية:**");
    lines.push(ar);
  }

  if (includeNotes && notes) {
    lines.push("");
    lines.push("**الشرح الأكاديمي المرفق في المنصة:**");
    lines.push(notes);
  }

  if (!md && !en && !ar && !notes) {
    lines.push("*(لا يتوفر نص مستخرج محفوظ لهذه الشريحة بعد — اعتمد على العنوان والسياق العام للمقرر.)*");
  }

  return lines.join("\n").trim();
}

function formatQuestionAsMarkdown(q: UnifiedQuestion, linkedSlide?: SlideItem | null, isBook = false): string {
  const lines: string[] = [];
  lines.push(`### السؤال (${q.id})`);
  if (cleanBlock(q.question_en)) {
    lines.push(`**نص السؤال (EN):** ${cleanBlock(q.question_en)}`);
  }
  if (cleanBlock(q.question_ar) && cleanBlock(q.question_ar) !== cleanBlock(q.question_en)) {
    lines.push(`**نص السؤال (AR):** ${cleanBlock(q.question_ar)}`);
  }

  const optsEn = Array.isArray(q.options_en) ? q.options_en : [];
  const optsAr = Array.isArray(q.options_ar) ? q.options_ar : [];
  if (optsEn.length > 0) {
    lines.push("");
    lines.push("**الخيارات:**");
    optsEn.forEach((opt, idx) => {
      const letter = String.fromCharCode(65 + idx);
      const arPart = optsAr[idx] && optsAr[idx] !== opt ? ` — ${optsAr[idx]}` : "";
      const mark = idx === q.correct_answer ? " [الإجابة المعتمدة]" : "";
      lines.push(`- ${letter}) ${opt}${arPart}${mark}`);
    });
  }

  if (cleanBlock(q.why_correct)) {
    lines.push("");
    lines.push(`**تعليل الإجابة الصحيحة:** ${cleanBlock(q.why_correct)}`);
  }
  if (cleanBlock(q.exam_tip)) {
    lines.push(`**تلميح امتحاني:** ${cleanBlock(q.exam_tip)}`);
  }
  if (linkedSlide) {
    lines.push("");
    lines.push("**الشريحة المرجعية المرتبطة بالسؤال:**");
    lines.push(formatSlideAsMarkdown(linkedSlide, isBook, true));
  }

  return lines.join("\n").trim();
}

export function buildAskAiPrompt(params: {
  subject: SubjectMeta;
  context: AskAiContext;
  scope: "single" | "lecture";
  goalId: string;
  customQuestion: string;
  includeNotes?: boolean;
}): BuiltAskAiPrompt {
  const { subject, context, scope, goalId, customQuestion, includeNotes = true } = params;
  const isBook = subject.page_layout === "book";
  const trackLabel = subject.track === "practical" ? "عملي (اختبار عملي)" : "نظري (اختبار نظري)";
  const preset = ASK_AI_GOALS.find((g) => g.id === goalId) || ASK_AI_GOALS[0];
  const userQ = cleanBlock(customQuestion);

  let scopeMetaLine = "";
  let embeddedContent = "";
  let contentLabel = "";
  let contentTag = "";
  let slideCount = 1;

  if (context.kind === "question") {
    scopeMetaLine = `- النطاق: سؤال من بنك الأسئلة (${context.question.id})${context.question.slide_ref ? ` · المرجع: ${context.question.slide_ref}` : ""}`;
    embeddedContent = formatQuestionAsMarkdown(context.question, context.linkedSlide, isBook);
    contentLabel = "محتوى السؤال والخيارات المرفق";
    contentTag = context.question.id;
    slideCount = context.linkedSlide ? 1 : 0;
  } else if (context.kind === "lecture" || (context.kind === "slide" && scope === "lecture")) {
    const lec = context.kind === "lecture" ? context.lecture : context.lecture;
    const list = context.lectureSlides && context.lectureSlides.length > 0
      ? context.lectureSlides
      : context.kind === "slide"
        ? [context.slide]
        : [];
    slideCount = list.length;
    const lecName = lec ? `${lec.id} — ${lec.title_ar}${lec.title_en ? ` (${lec.title_en})` : ""}` : "المحاضرة الحالية";
    scopeMetaLine = `- النطاق: ${isBook ? "الفصل كاملاً" : "المحاضرة كاملة"} (${lecName} · ${slideCount} ${isBook ? "صفحة" : "شريحة"})`;
    embeddedContent = [
      `## ${lecName}`,
      "",
      ...list.map((s) => formatSlideAsMarkdown(s, isBook, includeNotes))
    ].join("\n\n");
    contentLabel = `محتوى ${isBook ? "الفصل" : "المحاضرة"} المرفق`;
    contentTag = `${slideCount} ${isBook ? "صفحة" : "شريحة"} · Markdown`;
  } else {
    const s = context.slide;
    const lec = context.lecture;
    const lecPart = lec ? ` | ${lec.id}: ${lec.title_ar}` : s.lecture_id ? ` | ${s.lecture_id}` : "";
    scopeMetaLine = `- النطاق: ${isBook ? "صفحة" : "شريحة"} واحدة (${s.ref}${lecPart})`;
    embeddedContent = formatSlideAsMarkdown(s, isBook, includeNotes);
    contentLabel = `محتوى ${isBook ? "الصفحة" : "الشريحة"} المرفق داخل البرومبت`;
    contentTag = `${s.ref} · Markdown`;
    slideCount = 1;
  }

  const systemHeader = [
    "[System Prompt — معلم جامعي متخصص]",
    `أنت أستاذ جامعي خبير في مادة «${subject.name_ar}» (${subject.name_en}) لقسم علوم الحاسب (المستوى الثالث، الفصل الدراسي ${subject.term === 1 ? "الأول" : "الثاني"}).`,
    "مهمتك مساعدتي في فهم المنهج المعتمد بدقة أكاديمية عالية وبأسلوب عربي واضح ومنظّم، مع الحفاظ على المصطلحات الإنجليزية التقنية بين قوسين والالتزام الصارم بالمحتوى المرفق دون اختلاق معلومات خارج المقرر.",
    "",
    "بيانات المقرر:",
    `- المادة: ${subject.name_ar} (${subject.name_en}) [${subject.code.toUpperCase()}]`,
    `- المسار: ${trackLabel}`,
    `- مدرس المقرر: ${subject.professor_name || "غير محدد"}`,
    `- لغة المادة: ${subject.arabic_only ? "عربي خالص" : "إنجليزي مع شرح عربي"}`,
    scopeMetaLine,
    "",
    "المطلوب منك الآن:",
    userQ ? `- سؤالي المحدد: ${userQ}` : `- ${preset.instruction}`
  ].join("\n");

  const closingInstruction =
    "ابدأ الإجابة مباشرة بشكل منظم (عناوين قصيرة، نقاط واضحة، وتنبيه على أي فخ امتحاني إن وُجد).";

  const fullPrompt = [
    systemHeader,
    "",
    "---",
    "### المحتوى المرجعي المرفق (Markdown):",
    embeddedContent,
    "---",
    "",
    closingInstruction
  ].join("\n");

  return {
    systemHeader,
    embeddedContent,
    closingInstruction,
    fullPrompt,
    contentLabel,
    contentTag,
    contentCharCount: embeddedContent.length,
    slideCount
  };
}
