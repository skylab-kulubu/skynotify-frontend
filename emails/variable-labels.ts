/**
 * The name a person reads for a template variable, in place of the name the
 * body reaches it by (`{{.EventUrl}}` → "Etkinlik bağlantısı"). The Template
 * seed writes the labels of each template's variables to SkyNotify
 * (`variable_labels`, the repo's set; an operator may write their own over
 * one in the panel), and the panel falls back to this list for a template
 * that has none yet. A name missing here is shown as a label made from the
 * name itself (src/lib/variable-labels.ts).
 *
 * Kept apart from the .tsx files on purpose: the seed sends each .tsx as the
 * template's JSX source, so a label written there would make every template a
 * new version, and a send waiting on approval would have to be resubmitted
 * (mail_approval.template_republished). Labels change no version.
 *
 * One list for every template, because a name means the same thing in each
 * (EventName is the event's name everywhere). Short, plain Turkish: what the
 * field holds, as a sender would say it. `description` only where the label
 * alone leaves a sender guessing.
 */
export interface VariableLabelEntry {
  label: string;
  description?: string;
}

export const VARIABLE_LABELS: Readonly<Record<string, VariableLabelEntry>> = {
  // Filled by the mailer for each recipient.
  Email: { label: "Alıcının e-postası" },
  FullName: { label: "Alıcının adı" },
  UnsubscribeUrl: { label: "Abonelikten çıkma bağlantısı" },

  // A free announcement and a news send.
  Subject: { label: "Konu" },
  Preheader: { label: "Önizleme metni", description: "Posta kutusunda konunun yanında görünen kısa metin." },
  Heading: { label: "Başlık" },
  Title: { label: "Başlık" },
  Summary: { label: "Özet" },
  BodyHtml: { label: "Gövde" },
  FullBody: { label: "Tam metin" },
  HeroUrl: { label: "Kapak görseli" },
  HeroAlt: { label: "Kapak görselinin açıklaması" },
  CtaLabel: { label: "Buton yazısı" },
  CtaUrl: { label: "Buton bağlantısı" },
  CtaHref: { label: "Buton bağlantısı" },
  ReadMoreUrl: { label: "Devamını oku bağlantısı" },
  KindLabel: { label: "Tür" },
  AudienceReason: { label: "Neden aldığı" },
  CategoryLabel: { label: "Kategori" },

  // The person.
  FirstName: { label: "Ad" },
  LastName: { label: "Soyad" },
  firstName: { label: "Ad" },
  Username: { label: "Kullanıcı adı" },
  username: { label: "Kullanıcı adı" },
  SchoolEmail: { label: "Okul e-postası" },
  SkyNumber: { label: "SKY numarası" },
  CreatedAt: { label: "Hesap açılış tarihi" },
  OldEmail: { label: "Eski e-posta" },
  NewEmail: { label: "Yeni e-posta" },
  recipientName: { label: "Alıcının adı" },

  // Account and sign-in.
  code: { label: "Kod" },
  codeExpirationMinutes: { label: "Kodun geçerlilik süresi (dakika)" },
  link: { label: "Bağlantı" },
  linkExpirationMinutes: { label: "Bağlantının geçerlilik süresi (dakika)" },
  realmDisplayName: { label: "Kuruluş adı" },
  subjectKey: { label: "Konu türü" },
  purpose: { label: "Amaç" },
  confirmUrl: { label: "Onay bağlantısı" },
  withdrawUrl: { label: "Geri çekme bağlantısı" },
  SecureAccountUrl: { label: "Hesabı koruma bağlantısı" },
  Deadline: { label: "Son tarih" },
  DeviceLabel: { label: "Cihaz" },
  EventTitle: { label: "Olay" },
  EventDetail: { label: "Olayın ayrıntısı" },
  IpAddress: { label: "IP adresi" },
  Location: { label: "Konum" },
  OccurredAt: { label: "Zaman" },
  ClubAddress: { label: "Kulüp adresi", description: "SkyMail'in kişiye verdiği ya da bıraktığı kulüp e-posta adresi." },

  // Events.
  EventId: { label: "Etkinlik kimliği" },
  EventName: { label: "Etkinlik adı" },
  Message: { label: "Mesaj metni" },
  Paragraphs: { label: "Mesajın satırları" },
  OrganizerName: { label: "Düzenleyenin adı" },
  PreferencesUrl: { label: "Etkinlik mesajı tercihleri bağlantısı" },
  EventDate: { label: "Etkinlik tarihi" },
  EventStart: { label: "Etkinlik başlangıcı" },
  EventUrl: { label: "Etkinlik bağlantısı" },
  EventBannerUrl: { label: "Etkinlik afişi" },
  StartsAt: { label: "Başlangıç" },
  EndsAt: { label: "Bitiş" },
  NewStartsAt: { label: "Yeni başlangıç" },
  NewEndsAt: { label: "Yeni bitiş" },
  Venue: { label: "Yer" },
  NewVenue: { label: "Yeni yer" },
  MapUrl: { label: "Harita bağlantısı" },
  OwnerTeam: { label: "Düzenleyen ekip" },
  Theme: { label: "Tema" },
  ChangeSummary: { label: "Değişikliklerin özeti" },
  ChangedFields: { label: "Değişen alanlar" },
  CancelReason: { label: "İptal nedeni" },
  CancelledBy: { label: "İptal eden" },
  Reason: { label: "Neden" },
  TeamName: { label: "Ekip" },
  ActorName: { label: "İşlemi yapan" },
  Management: { label: "Yönetim yetkisi" },
  Visibility: { label: "Görünürlük" },
  PanelUrl: { label: "Panel bağlantısı" },
  DoorUrl: { label: "Kapı bağlantısı" },
  Items: { label: "Öğeler" },

  // Tickets.
  TicketCode: { label: "Bilet kodu" },
  TicketUrl: { label: "Bilet bağlantısı" },
  TicketQrUrl: { label: "Bilet QR kodu" },
  TicketNote: { label: "Bilet notu" },
  TicketNoteLink: { label: "Bilet notundaki bağlantı" },
  TicketNoteParts: { label: "Bilet notunun parçaları" },
  TicketNoteWhatsApp: { label: "Bilet notundaki WhatsApp bağlantısı" },

  // Attendance and certificates.
  Attended: { label: "Katıldığı oturum sayısı" },
  AttendeeNote: { label: "Katılımcı notu" },
  AttendeeNoteParts: { label: "Katılımcı notunun parçaları" },
  AwardName: { label: "Ödül" },
  CompetitionName: { label: "Yarışma adı" },
  CompetitionId: { label: "Yarışma kimliği" },
  ResultUrl: { label: "Sonuç sayfası bağlantısı" },
  CertificateCount: { label: "Sertifika sayısı" },
  CertificateLine: { label: "Sertifika koşulu" },
  CertificateNote: { label: "Sertifika notu" },
  CountedTotal: { label: "Sayılan oturum sayısı" },
  DayAttended: { label: "O gün katıldığı oturum" },
  DayLabel: { label: "Gün" },
  DaySessions: { label: "Günün oturumları" },
  DayTotal: { label: "O günün oturum sayısı" },
  Eligible: { label: "Sertifikayı hak etti" },
  HasRule: { label: "Katılım koşulu var" },
  IsLastDay: { label: "Son gün" },
  MinRequired: { label: "Gereken en az oturum" },
  MissedRequired: { label: "Kaçırılan zorunlu oturumlar" },
  MissingRequired: { label: "Eksik zorunlu oturumlar" },
  NotCounted: { label: "Sayılmayan oturumlar" },
  Program: { label: "Program" },
  Recorded: { label: "Kaydedilen oturumlar" },
  Remaining: { label: "Kalan oturumlar" },
  Sessions: { label: "Oturumlar" },
  Serial: { label: "Sertifika numarası" },
  VerifyURL: { label: "Doğrulama bağlantısı" },

  // Team tasks. A send's id is TaskId.
  TaskTitle: { label: "Görev" },
  TeamId: { label: "Ekip kimliği" },
  TeamTaskId: { label: "Görev kimliği" },
  DueAt: { label: "Son tarih" },

  // The rest of a team's work: meetings, polls, the leader's digest and status.
  MeetingTitle: { label: "Toplantı" },
  MeetingId: { label: "Toplantı kimliği" },
  Online: { label: "Çevrim içi bağlantısı var" },
  OldStartsAt: { label: "Önceki başlangıç", description: "Değişmediyse boş." },
  OldVenue: { label: "Önceki yer", description: "Değişmediyse boş." },
  PollTitle: { label: "Oylama" },
  PollId: { label: "Oylama kimliği" },
  WeekStart: { label: "Haftanın ilk günü" },
  WeekEnd: { label: "Haftanın son günü" },
  MeetingCount: { label: "Toplantı sayısı" },
  AttendanceRate: { label: "Devam oranı", description: "Tam sayı yüzde, işaretsiz. Hesaplanamayan haftada boş." },
  MissingCount: { label: "Eksik teslim sayısı" },
  AttentionCount: { label: "Dikkat isteyen üye sayısı" },
  Alerts: { label: "Uyarılar" },
  LastStatusAt: { label: "Son ekip durumu tarihi", description: "Hiç yazılmadıysa boş." },

  // The notices of a News version.
  NewsKind: { label: "Haber türü" },
  Late: { label: "Yayın zamanı geçmişti" },
  Live: { label: "Hemen yayımlandı" },
  Audience: { label: "Kime" },
  Url: { label: "Bağlantı" },

  // Apps: a role given in one, problem reports.
  AppName: { label: "Uygulama adı" },
  RoleName: { label: "Uygulama rolü" },

  // Club membership and management.
  Action: { label: "İşlem" },
  AdminRole: { label: "Yönetici rolü" },
  Amount: { label: "Tutar" },
  Board: { label: "Yönetim kurulu" },
  Change: { label: "Değişiklik" },
  Count: { label: "Sayı" },
  DaysLeft: { label: "Kalan gün" },
  EffectiveAt: { label: "Geçerlilik tarihi" },
  EndedOn: { label: "Üyelik yılının bittiği gün" },
  GroupId: { label: "Grup kimliği" },
  GroupName: { label: "Grup" },
  HideAt: { label: "Gizlenme tarihi" },
  LeaderName: { label: "Ekip lideri" },
  MemberCount: { label: "Üye sayısı" },
  Notice: { label: "Bildirim türü" },
  ReceivedOn: { label: "Ödeme günü" },
  RegisterURL: { label: "Hesap açma bağlantısı" },
  Role: { label: "Rol" },
  RolesAdded: { label: "Eklenen roller" },
  RolesRemoved: { label: "Kaldırılan roller" },
  Root: { label: "Üst grup" },
  Self: { label: "Kendisi mi" },
  SettingsURL: { label: "Ayarlar bağlantısı" },
  SubjectName: { label: "Kişi" },
  Teams: { label: "Ekipler" },
  YearLabel: { label: "Üyelik yılı" },

  // Team invitations, access requests and access reviews.
  ClosesAt: { label: "Kapanış tarihi" },
  DeclineUrl: { label: "Daveti reddetme bağlantısı" },
  ExpiresAt: { label: "Son gün" },
  InvitationsUrl: { label: "Davetler bağlantısı" },
  InviterName: { label: "Davet eden" },
  KeptCount: { label: "Kalan kayıt sayısı" },
  NotAppliedCount: { label: "Uygulanamayan çıkarma sayısı" },
  NoticeUrl: { label: "Aydınlatma metni bağlantısı" },
  PendingCount: { label: "Yanıtsız kayıt sayısı" },
  RemovedCount: { label: "Çıkarılan kayıt sayısı" },
  RequestsUrl: { label: "Talepler bağlantısı" },
  WaitingCount: { label: "Bekleyen talep sayısı", description: "Yalnız posta birden çok talebi anlatıyorsa gelir." },
  ReviewUrl: { label: "Gözden geçirme bağlantısı" },
  TeamCount: { label: "Ekip sayısı" },
  YtuLogin: { label: "YTÜ hesabıyla giriş" },

  // Approvals and failed sends.
  ApproveUrl: { label: "Onay bağlantısı" },
  AudienceKind: { label: "Kime (tür)" },
  AudienceName: { label: "Kime" },
  DeadlineAt: { label: "Son tarih" },
  DecidedBy: { label: "Karar veren" },
  Decision: { label: "Karar" },
  DecisionNote: { label: "Karar notu" },
  PreviewUrl: { label: "Önizleme bağlantısı" },
  RecipientCount: { label: "Alıcı sayısı" },
  RequestUrl: { label: "İstek bağlantısı" },
  RequesterName: { label: "İsteyen" },
  TemplateName: { label: "Şablon" },
  FailedCount: { label: "Ulaşmayan sayısı" },
  FirstError: { label: "İlk hata" },
  TaskId: { label: "Gönderim kimliği" },
  TaskUrl: { label: "Gönderim bağlantısı" },
  TotalCount: { label: "Toplam alıcı" },
  ReasonText: { label: "Nedenin açıklaması" },
  ScheduledAt: { label: "Gidiş zamanı" },
  Channels: { label: "Kanal" },
  SendUrl: { label: "Gönderim sayfası" },

  // Forms.
  answers: { label: "Yanıtlar" },
  deadlineAt: { label: "Son tarih" },
  duration: { label: "Süre" },
  formId: { label: "Form kimliği" },
  formTitle: { label: "Form adı" },
  forms: { label: "Formlar" },
  kind: { label: "Tür" },
  linkedFormId: { label: "Bağlı form kimliği" },
  minutes: { label: "Dakika" },
  nextFormId: { label: "Sonraki form kimliği" },
  questionCount: { label: "Soru sayısı" },
  reviewNote: { label: "İnceleme notu" },
  reviewedAt: { label: "İnceleme tarihi" },
  status: { label: "Durum" },
  submittedAt: { label: "Gönderilme tarihi" },
  totalPending: { label: "Bekleyen sayısı" },

  // SkyMail's new mail notices.
  MailUrl: { label: "SkyMail bağlantısı" },
  NewCount: { label: "Yeni ileti sayısı", description: "Son bildirimden beri gelen okunmamış ileti." },
  OpenCount: { label: "Açık konuşma sayısı", description: "info@ / Sahipsiz'in Açık'ında bekleyen konuşma." },
  QuestionCount: { label: "Açık soru sayısı", description: "Yanıt bekleyen \"bırakılsın mı?\" sorusu." },
  QuestionsUrl: { label: "Adresler bağlantısı" },
  TeamUrl: { label: "info@ / Sahipsiz bağlantısı" },
  UnreadCount: { label: "Okunmamış konuşma sayısı" },

  // SkyMail's mailbox size warning.
  AlertPercent: { label: "Uyarı eşiği (%)" },
  Percent: { label: "Doluluk (%)" },
  QuotaGb: { label: "Kota (GB)" },
  UsedGb: { label: "Kullanılan (GB)" },
};
