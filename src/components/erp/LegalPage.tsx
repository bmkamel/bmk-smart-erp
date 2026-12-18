type LegalSection = { heading: string; body: string[] };
type LegalDocument = {
  titleEn: string;
  titleAr: string;
  introEn: string;
  introAr: string;
  sectionsEn: LegalSection[];
  sectionsAr: LegalSection[];
};

export const LEGAL_CONTACT_EMAIL = "info@bmknexus.com";
export const LEGAL_LAST_UPDATED = "2026-12-18";

const terms: LegalDocument = {
  titleEn: "Terms of Use",
  titleAr: "شروط الاستخدام",
  introEn:
    "These terms govern use of Nexus Cloud ERP, a bilingual cloud ERP product by BMK Nexus (BMK = Business . Management . Knowledge), available at bmknexus.com.",
  introAr:
    "تنظم هذه الشروط استخدام برنامج Nexus Cloud ERP، وهو برنامج تخطيط موارد مؤسسية سحابي ثنائي اللغة من شركة BMK Nexus ‏(BMK = Business . Management . Knowledge)، والمتاح عبر موقع bmknexus.com.",
  sectionsEn: [
    {
      heading: "1. Product status",
      body: [
        "Nexus Cloud ERP is in active development. Features, screens, and workflows may change, be added, or be withdrawn as development progresses, and some capabilities described in product materials may not yet be available in the live product.",
        "No paid subscription or payment is offered through this website at present. If paid plans are introduced later, their prices and conditions will be published separately before any payment is requested.",
      ],
    },
    {
      heading: "2. Accounts and responsibility",
      body: [
        "You are responsible for the accuracy of the information you provide, for keeping your sign-in credentials confidential, and for all activity that takes place under your account. Notify us promptly at the contact address below if you suspect unauthorised access to your account.",
        "Company administrators are responsible for deciding which users may access their company workspace and for the permissions granted to those users.",
      ],
    },
    {
      heading: "3. Customer data ownership",
      body: [
        "Data that you or your company enter into Nexus Cloud ERP belongs to you or your company. BMK Nexus claims no ownership of customer data and uses it only to operate, secure, and improve the product, as described in the Privacy Policy.",
        "You are responsible for ensuring that you have the right to enter and process the data you submit, and for keeping your own records and backups of business-critical information while the product is in active development.",
      ],
    },
    {
      heading: "4. Acceptable use",
      body: [
        "You must not use the product for unlawful purposes; attempt to gain unauthorised access to other accounts, companies, or systems; interfere with the security or operation of the service; upload malicious code; or use the product to infringe the rights of others.",
        "Access may be suspended or terminated where use violates these terms or endangers the service or other users.",
      ],
    },
    {
      heading: "5. Availability and warranty",
      body: [
        "During active development the product is provided on an “as is” and “as available” basis, without warranties of uninterrupted availability, fitness for a particular purpose, or error-free operation. Maintenance, updates, and interruptions may occur without prior notice.",
        "Nothing in these terms limits liability that cannot be limited under applicable mandatory law.",
      ],
    },
    {
      heading: "6. Intellectual property",
      body: [
        "Nexus Cloud ERP, including its software, designs, content, documentation, and branding, is proprietary. © 2026 BMK Nexus (BMK — Business . Management . Knowledge). All Rights Reserved.",
        "No licence is granted by access to the website or by any public visibility of source code. Copying, modification, distribution, hosting, sale, or derivative works require prior written permission, requested through the contact address below.",
      ],
    },
    {
      heading: "7. Third-party services",
      body: [
        "The product relies on third-party infrastructure and service providers for hosting, authentication, and communications. Their availability and terms may affect the service, and BMK Nexus is not responsible for failures outside its reasonable control.",
      ],
    },
    {
      heading: "8. Changes to these terms",
      body: [
        "These terms may be updated as the product develops. The version published on this page applies from its publication date, shown below. Continued use after an update constitutes acceptance of the updated terms.",
      ],
    },
  ],
  sectionsAr: [
    {
      heading: "١. حالة المنتج",
      body: [
        "برنامج Nexus Cloud ERP قيد التطوير النشط حالياً. قد تتغير الخصائص والشاشات وسير العمل أو تُضاف أو تُسحب مع تقدم التطوير، وقد لا تكون بعض القدرات الموصوفة في مواد المنتج متاحة بعد في المنتج الحي.",
        "لا يُعرض حالياً أي اشتراك مدفوع أو دفع عبر هذا الموقع. وإذا قُدّمت خطط مدفوعة لاحقاً، فستُنشر أسعارها وشروطها بصورة مستقلة قبل طلب أي دفع.",
      ],
    },
    {
      heading: "٢. الحسابات والمسؤولية",
      body: [
        "أنت مسؤول عن دقة المعلومات التي تقدمها، وعن الحفاظ على سرية بيانات تسجيل الدخول الخاصة بك، وعن جميع الأنشطة التي تتم من خلال حسابك. أبلغنا فوراً على عنوان التواصل أدناه إذا اشتبهت في وصول غير مصرح به إلى حسابك.",
        "مسؤولو الشركة مسؤولون عن تحديد المستخدمين المسموح لهم بالوصول إلى مساحة عمل شركتهم وعن الصلاحيات الممنوحة لهؤلاء المستخدمين.",
      ],
    },
    {
      heading: "٣. ملكية بيانات العملاء",
      body: [
        "البيانات التي تدخلها أنت أو شركتك في برنامج Nexus Cloud ERP ملك لك أو لشركتك. لا تدّعي BMK Nexus أي ملكية لبيانات العملاء، وتستخدمها فقط لتشغيل المنتج وتأمينه وتحسينه، على النحو الموضح في سياسة الخصوصية.",
        "أنت مسؤول عن التأكد من حقك في إدخال البيانات التي تقدمها ومعالجتها، وعن الاحتفاظ بسجلاتك ونسخك الاحتياطية الخاصة للمعلومات الحيوية لأعمالك أثناء فترة التطوير النشط للمنتج.",
      ],
    },
    {
      heading: "٤. الاستخدام المقبول",
      body: [
        "يجب ألا تستخدم المنتج لأغراض غير مشروعة؛ أو تحاول الوصول غير المصرح به إلى حسابات أو شركات أو أنظمة أخرى؛ أو تتدخل في أمن الخدمة أو تشغيلها؛ أو ترفع برمجيات خبيثة؛ أو تستخدم المنتج بما ينتهك حقوق الآخرين.",
        "قد يُعلَّق الوصول أو يُنهى إذا انتهك الاستخدام هذه الشروط أو عرّض الخدمة أو المستخدمين الآخرين للخطر.",
      ],
    },
    {
      heading: "٥. الإتاحة والضمان",
      body: [
        "خلال فترة التطوير النشط يُقدَّم المنتج «كما هو» و«حسب الإتاحة»، دون ضمانات بالإتاحة دون انقطاع أو الملاءمة لغرض معين أو التشغيل الخالي من الأخطاء. وقد تحدث أعمال صيانة وتحديثات وانقطاعات دون إشعار مسبق.",
        "لا يحدّ أي بند في هذه الشروط من المسؤولية التي لا يمكن الحد منها بموجب القانون الإلزامي المعمول به.",
      ],
    },
    {
      heading: "٦. الملكية الفكرية",
      body: [
        "برنامج Nexus Cloud ERP، بما في ذلك برمجياته وتصاميمه ومحتواه ووثائقه وهويته، ملكية خاصة محفوظة. © 2026 BMK Nexus ‏(BMK — Business . Management . Knowledge). جميع الحقوق محفوظة.",
        "لا يُمنح أي ترخيص من خلال الوصول إلى الموقع أو من خلال أي ظهور علني للشفرة المصدرية. ويتطلب النسخ أو التعديل أو التوزيع أو الاستضافة أو البيع أو الأعمال المشتقة إذناً كتابياً مسبقاً يُطلب عبر عنوان التواصل أدناه.",
      ],
    },
    {
      heading: "٧. خدمات الطرف الثالث",
      body: [
        "يعتمد المنتج على بنية تحتية ومقدمي خدمات من طرف ثالث للاستضافة والمصادقة والاتصالات. وقد تؤثر إتاحتهم وشروطهم في الخدمة، ولا تتحمل BMK Nexus مسؤولية الأعطال الخارجة عن سيطرتها المعقولة.",
      ],
    },
    {
      heading: "٨. تعديل هذه الشروط",
      body: [
        "قد تُحدَّث هذه الشروط مع تطور المنتج. وتسري النسخة المنشورة في هذه الصفحة من تاريخ نشرها الموضح أدناه. ويُعد استمرار الاستخدام بعد أي تحديث قبولاً للشروط المحدَّثة.",
      ],
    },
  ],
};

const privacy: LegalDocument = {
  titleEn: "Privacy Policy",
  titleAr: "سياسة الخصوصية",
  introEn:
    "This policy explains what data Nexus Cloud ERP by BMK Nexus (BMK = Business . Management . Knowledge) processes, why, and how to contact us about it. Nexus Cloud ERP is in active development; this policy will be updated as the product matures.",
  introAr:
    "توضح هذه السياسة البيانات التي يعالجها برنامج Nexus Cloud ERP من شركة BMK Nexus ‏(BMK = Business . Management . Knowledge)، وأسباب معالجتها، وكيفية التواصل معنا بشأنها. البرنامج قيد التطوير النشط حالياً، وستُحدَّث هذه السياسة مع نضج المنتج.",
  sectionsEn: [
    {
      heading: "1. Data we process",
      body: [
        "Account data: the name and email address you provide when creating an account or contacting us, and authentication records needed to sign you in securely.",
        "Company and workspace data: the business records that you and authorised users enter into your company workspace, such as company settings, users and permissions, and accounting and operational records. This data belongs to your company (see the Terms of Use).",
        "Contact messages: the name, email address, and message content you submit through the contact form or by email.",
        "Technical data: limited logs generated by operating the service, such as timestamps, error records, and security/audit events, used to keep the service secure and working.",
      ],
    },
    {
      heading: "2. Why we process data",
      body: [
        "We process data to provide and operate the product, authenticate users, enforce company-level access permissions, respond to contact messages, maintain security and audit trails, diagnose errors, and improve the product during its development.",
      ],
    },
    {
      heading: "3. No sale of data",
      body: [
        "We do not sell personal data or customer company data, and we do not use it for third-party advertising.",
        "Data is shared only with the infrastructure and service providers needed to run the product (such as hosting, database, authentication, and email delivery), and only to the extent needed for them to provide those services, or where disclosure is required by law.",
      ],
    },
    {
      heading: "4. Security",
      body: [
        "We apply access controls so that users can reach only the companies and data they are authorised for, keep audit records of significant actions, and rely on established hosting and authentication providers. No online service can guarantee absolute security; please protect your sign-in credentials and report suspected unauthorised access promptly.",
      ],
    },
    {
      heading: "5. Cookies and local storage",
      body: [
        "Nexus Cloud ERP uses functional browser storage only: local storage for your language and appearance preferences, setup progress, and sign-in session, and a functional cookie that remembers sidebar state. We do not use advertising or analytics tracking cookies.",
        "You can clear this storage in your browser at any time; doing so may sign you out and reset your preferences.",
      ],
    },
    {
      heading: "6. Retention",
      body: [
        "Account and workspace data are kept while your account and company workspace remain active. Technical and audit logs are kept for the period needed for security, troubleshooting, and accounting-integrity purposes. Data may be deleted or anonymised when it is no longer needed for these purposes.",
      ],
    },
    {
      heading: "7. Your requests and rights",
      body: [
        "You may ask us about the personal data we hold about you and request access, correction, or deletion, subject to legal and accounting-integrity obligations that may require certain records to be retained. Company workspace data is controlled by your company administrators; requests concerning it may need their involvement.",
        "Send requests to the contact address below and we will respond within a reasonable time.",
      ],
    },
    {
      heading: "8. Changes to this policy",
      body: [
        "This policy may be updated as the product develops. The version published on this page applies from its publication date, shown below; material changes will be reflected here before they take effect where practicable.",
      ],
    },
  ],
  sectionsAr: [
    {
      heading: "١. البيانات التي نعالجها",
      body: [
        "بيانات الحساب: الاسم وعنوان البريد الإلكتروني اللذان تقدّمهما عند إنشاء حساب أو التواصل معنا، وسجلات المصادقة اللازمة لتسجيل دخولك بأمان.",
        "بيانات الشركة ومساحة العمل: السجلات التجارية التي تدخلها أنت والمستخدمون المصرح لهم في مساحة عمل شركتك، مثل إعدادات الشركة والمستخدمين والصلاحيات والسجلات المحاسبية والتشغيلية. وهذه البيانات ملك لشركتك (راجع شروط الاستخدام).",
        "رسائل التواصل: الاسم وعنوان البريد الإلكتروني ومحتوى الرسالة التي ترسلها عبر نموذج التواصل أو بالبريد الإلكتروني.",
        "البيانات التقنية: سجلات محدودة تنشأ عن تشغيل الخدمة، مثل الطوابع الزمنية وسجلات الأخطاء وأحداث الأمن والتدقيق، وتُستخدم للحفاظ على أمن الخدمة وعملها.",
      ],
    },
    {
      heading: "٢. أسباب معالجة البيانات",
      body: [
        "نعالج البيانات لتقديم المنتج وتشغيله، ومصادقة المستخدمين، وفرض صلاحيات الوصول على مستوى الشركة، والرد على رسائل التواصل، والحفاظ على الأمن وسجلات التدقيق، وتشخيص الأخطاء، وتحسين المنتج أثناء تطويره.",
      ],
    },
    {
      heading: "٣. عدم بيع البيانات",
      body: [
        "لا نبيع البيانات الشخصية ولا بيانات شركات العملاء، ولا نستخدمها في إعلانات الطرف الثالث.",
        "لا تُشارك البيانات إلا مع مقدمي البنية التحتية والخدمات اللازمين لتشغيل المنتج (مثل الاستضافة وقواعد البيانات والمصادقة وتوصيل البريد الإلكتروني)، وبقدر ما يلزمهم لتقديم تلك الخدمات فقط، أو حيث يفرض القانون الإفصاح.",
      ],
    },
    {
      heading: "٤. الأمن",
      body: [
        "نطبق ضوابط وصول بحيث لا يصل المستخدمون إلا إلى الشركات والبيانات المصرح لهم بها، ونحتفظ بسجلات تدقيق للإجراءات المهمة، ونعتمد على مقدمي استضافة ومصادقة راسخين. ولا تستطيع أي خدمة عبر الإنترنت ضمان الأمن المطلق؛ لذا يرجى حماية بيانات تسجيل الدخول والإبلاغ فوراً عن أي وصول غير مصرح به يُشتبه فيه.",
      ],
    },
    {
      heading: "٥. ملفات تعريف الارتباط والتخزين المحلي",
      body: [
        "يستخدم برنامج Nexus Cloud ERP تخزين المتصفح الوظيفي فقط: التخزين المحلي لتفضيلات اللغة والمظهر وتقدم الإعداد وجلسة تسجيل الدخول، وملف تعريف ارتباط وظيفي يتذكر حالة الشريط الجانبي. ولا نستخدم ملفات تعريف ارتباط إعلانية أو تتبعية للتحليلات.",
        "يمكنك مسح هذا التخزين من متصفحك في أي وقت؛ وقد يؤدي ذلك إلى تسجيل خروجك وإعادة تعيين تفضيلاتك.",
      ],
    },
    {
      heading: "٦. الاحتفاظ بالبيانات",
      body: [
        "يُحتفظ ببيانات الحساب ومساحة العمل ما دام حسابك ومساحة عمل شركتك نشطين. ويُحتفظ بالسجلات التقنية وسجلات التدقيق للفترة اللازمة لأغراض الأمن ومعالجة الأعطال وسلامة المحاسبة. وقد تُحذف البيانات أو تُجهَّل هويتها عندما لا تعود لازمة لهذه الأغراض.",
      ],
    },
    {
      heading: "٧. طلباتك وحقوقك",
      body: [
        "يمكنك سؤالنا عن البيانات الشخصية التي نحتفظ بها عنك وطلب الوصول إليها أو تصحيحها أو حذفها، مع مراعاة الالتزامات القانونية والتزامات سلامة المحاسبة التي قد تفرض الاحتفاظ بسجلات معينة. وتخضع بيانات مساحة عمل الشركة لسيطرة مسؤولي شركتك؛ وقد تتطلب الطلبات المتعلقة بها مشاركتهم.",
        "أرسل الطلبات إلى عنوان التواصل أدناه وسنرد خلال مدة معقولة.",
      ],
    },
    {
      heading: "٨. تعديل هذه السياسة",
      body: [
        "قد تُحدَّث هذه السياسة مع تطور المنتج. وتسري النسخة المنشورة في هذه الصفحة من تاريخ نشرها الموضح أدناه؛ وستنعكس التغييرات الجوهرية هنا قبل سريانها حيثما أمكن عملياً.",
      ],
    },
  ],
};

const documents = { terms, privacy } as const;

function LegalSections({ sections }: { sections: LegalSection[] }) {
  return (
    <div className="grid gap-6">
      {sections.map((section) => (
        <section key={section.heading}>
          <h2 className="text-lg font-semibold text-foreground">{section.heading}</h2>
          {section.body.map((paragraph) => (
            <p key={paragraph} className="mt-2 leading-7 text-muted-foreground">
              {paragraph}
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}

export function LegalPage({ kind }: { kind: keyof typeof documents }) {
  const doc = documents[kind];
  const other = kind === "terms" ? "/privacy" : "/terms";
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <nav aria-label="Legal" className="mb-8 flex flex-wrap gap-4 text-sm">
        <a className="underline" href="/">
          Nexus Cloud ERP — BMK Nexus
        </a>
        <a className="underline" href="/terms">
          Terms of Use · شروط الاستخدام
        </a>
        <a className="underline" href="/privacy">
          Privacy Policy · سياسة الخصوصية
        </a>
      </nav>

      <article dir="rtl" lang="ar" className="grid gap-6">
        <header>
          <h1 className="text-3xl font-bold text-foreground">{doc.titleAr}</h1>
          <p className="mt-3 leading-7 text-muted-foreground">{doc.introAr}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            آخر تحديث: <span dir="ltr">{LEGAL_LAST_UPDATED}</span>
          </p>
        </header>
        <LegalSections sections={doc.sectionsAr} />
      </article>

      <hr className="my-10 border-border" />

      <article dir="ltr" lang="en" className="grid gap-6">
        <header>
          <h1 className="text-3xl font-bold text-foreground">{doc.titleEn}</h1>
          <p className="mt-3 leading-7 text-muted-foreground">{doc.introEn}</p>
          <p className="mt-2 text-sm text-muted-foreground">Last updated: {LEGAL_LAST_UPDATED}</p>
        </header>
        <LegalSections sections={doc.sectionsEn} />
      </article>

      <footer className="mt-10 grid gap-2 border-t border-border pt-6 text-sm text-muted-foreground">
        <p dir="rtl" lang="ar">
          للتواصل بشأن هذه الصفحة:{" "}
          <a dir="ltr" className="underline" href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
            {LEGAL_CONTACT_EMAIL}
          </a>
        </p>
        <p dir="ltr" lang="en">
          Contact about this page:{" "}
          <a className="underline" href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
            {LEGAL_CONTACT_EMAIL}
          </a>{" "}
          ·{" "}
          <a className="underline" href={other}>
            {other === "/terms" ? "Terms of Use" : "Privacy Policy"}
          </a>
        </p>
        <p dir="ltr">
          Nexus Cloud ERP by BMK Nexus (BMK = Business . Management . Knowledge). © 2026 BMK Nexus.
          All Rights Reserved.
        </p>
      </footer>
    </main>
  );
}
