ALTER TABLE public_content ADD COLUMN hero_label TEXT NOT NULL DEFAULT 'شهر من الأشهر الحُرُم';
--> statement-breakpoint
ALTER TABLE public_content ADD COLUMN brand_label TEXT NOT NULL DEFAULT 'منظّم العبادات';
--> statement-breakpoint
ALTER TABLE public_content ADD COLUMN profile_hint TEXT NOT NULL DEFAULT 'احفظ عباداتك وتقدّمك في ملفك الشخصي.';
--> statement-breakpoint
ALTER TABLE public_content ADD COLUMN default_theme TEXT NOT NULL DEFAULT 'system';
