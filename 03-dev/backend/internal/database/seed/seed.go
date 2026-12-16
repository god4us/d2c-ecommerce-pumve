package seed

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

type sizeChartRow struct {
	Size             string `json:"size"`
	ChestWidthCm     int    `json:"chestWidthCm"`
	BodyLengthCm     int    `json:"bodyLengthCm"`
	SleeveOrInseamCm int    `json:"sleeveOrInseamCm"`
}

type seedVariant struct {
	SKU   string
	Size  string
	Color string
	Stock int
}

type seedProduct struct {
	Slug         string
	CategorySlug string
	Name         string
	Description  string
	Gender       string
	CuttingType  string
	MaterialInfo          string
	SizeChart             []sizeChartRow
	SizeChartTemplateName string
	BasePrice             int64
	WeightGram   int
	ImageURL     string
	AltText      string
	Variants     []seedVariant
	InDrop       bool
}

func Run(ctx context.Context, pool *pgxpool.Pool) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	custHash, err := bcrypt.GenerateFromPassword([]byte("password123"), 10)
	if err != nil {
		return err
	}
	adminHash, err := bcrypt.GenerateFromPassword([]byte("admin12345"), 10)
	if err != nil {
		return err
	}

	// 1. Seed Users (CUSTOMER + ADMIN)
	var custID string
	err = tx.QueryRow(ctx, `
		INSERT INTO users (full_name, email, password_hash, phone, role)
		VALUES ('Rifky Firdaus', 'rifky@pumve.id', $1, '081234567890', 'CUSTOMER')
		ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
		RETURNING id::text
	`, string(custHash)).Scan(&custID)
	if err != nil {
		return fmt.Errorf("seed customer: %w", err)
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO users (full_name, email, password_hash, phone, role)
		VALUES ('Raka Aditya (Ops)', 'admin@pumve.id', $1, '081199887766', 'ADMIN')
		ON CONFLICT (email) DO NOTHING
	`, string(adminHash))
	if err != nil {
		return fmt.Errorf("seed admin: %w", err)
	}

	// 2. Seed Primary Address for Customer (Neutral Jakarta Selatan demo address)
	_, err = tx.Exec(ctx, `
		UPDATE user_addresses
		SET province_name = 'DKI Jakarta',
		    city_name = 'Jakarta Selatan',
		    district_name = 'Kebayoran Baru',
		    postal_code = '12110',
		    biteship_area_id = 'IDNP6DKI12110',
		    address_detail = 'Jl. Senopati No. 18, Kebayoran Baru, Jakarta Selatan',
		    updated_at = NOW()
		WHERE user_id = $1 AND postal_code = '44191'
	`, custID)
	if err != nil {
		return fmt.Errorf("migrate seed address: %w", err)
	}

	var addrCount int
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM user_addresses WHERE user_id = $1`, custID).Scan(&addrCount); err != nil {
		return err
	}
	if addrCount == 0 {
		_, err = tx.Exec(ctx, `
			INSERT INTO user_addresses (
				user_id, recipient_name, phone, province_name, city_name, district_name,
				postal_code, biteship_area_id, address_detail, is_primary
			) VALUES (
				$1, 'Rifky Firdaus', '081234567890', 'DKI Jakarta', 'Jakarta Selatan', 'Kebayoran Baru',
				'12110', 'IDNP6DKI12110', 'Jl. Senopati No. 18, Kebayoran Baru, Jakarta Selatan', TRUE
			)
		`, custID)
		if err != nil {
			return fmt.Errorf("seed address: %w", err)
		}
	}

	// 3. Seed Categories
	catIDs := make(map[string]string)
	for idx, cat := range []struct{ Name, Slug string }{
		{"Baju", "baju"},
		{"Celana", "celana"},
	} {
		var catID string
		err := tx.QueryRow(ctx, `
			INSERT INTO categories (name, slug, sort_order)
			VALUES ($1, $2, $3)
			ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
			RETURNING id::text
		`, cat.Name, cat.Slug, idx+1).Scan(&catID)
		if err != nil {
			return fmt.Errorf("seed category %s: %w", cat.Slug, err)
		}
		catIDs[cat.Slug] = catID
	}
	for idx, cat := range []struct{ Name, Slug string }{
		{"Jaket", "jaket"},
		{"Topi", "topi"},
	} {
		_, err := tx.Exec(ctx, `
			INSERT INTO categories (name, slug, sort_order)
			VALUES ($1, $2, $3)
			ON CONFLICT (slug) DO NOTHING
		`, cat.Name, cat.Slug, idx+3)
		if err != nil {
			return fmt.Errorf("seed category %s: %w", cat.Slug, err)
		}
	}

	teeChart := []sizeChartRow{
		{Size: "S", ChestWidthCm: 56, BodyLengthCm: 68, SleeveOrInseamCm: 22},
		{Size: "M", ChestWidthCm: 59, BodyLengthCm: 71, SleeveOrInseamCm: 23},
		{Size: "L", ChestWidthCm: 62, BodyLengthCm: 74, SleeveOrInseamCm: 24},
		{Size: "XL", ChestWidthCm: 65, BodyLengthCm: 77, SleeveOrInseamCm: 25},
	}
	hoodieChart := []sizeChartRow{
		{Size: "S", ChestWidthCm: 60, BodyLengthCm: 69, SleeveOrInseamCm: 60},
		{Size: "M", ChestWidthCm: 63, BodyLengthCm: 72, SleeveOrInseamCm: 61},
		{Size: "L", ChestWidthCm: 66, BodyLengthCm: 75, SleeveOrInseamCm: 63},
		{Size: "XL", ChestWidthCm: 69, BodyLengthCm: 78, SleeveOrInseamCm: 64},
	}
	pantChart := []sizeChartRow{
		{Size: "S", ChestWidthCm: 38, BodyLengthCm: 101, SleeveOrInseamCm: 71},
		{Size: "M", ChestWidthCm: 40, BodyLengthCm: 103, SleeveOrInseamCm: 72},
		{Size: "L", ChestWidthCm: 42, BodyLengthCm: 105, SleeveOrInseamCm: 73},
		{Size: "XL", ChestWidthCm: 45, BodyLengthCm: 107, SleeveOrInseamCm: 74},
	}

	products := []seedProduct{
		{
			Slug:                  "panthera-boxy-heavyweight-tee-black",
			CategorySlug:          "baju",
			Name:                  "PUMVE Panthera Boxy Heavyweight Tee — Jet Black",
			Description:           "Siluet boxy arsitektural dengan bahu jatuh terstruktur. Diproduksi di Bandung menggunakan 100% Cotton Combed 280 GSM.",
			Gender:                "UNISEX",
			CuttingType:           "BOXY",
			MaterialInfo:          "100% Cotton Combed 280 GSM • Rib Kerah 3cm Padat",
			SizeChart:             teeChart,
			SizeChartTemplateName: "Kaos Boxy",
			BasePrice:             289000,
			WeightGram:   340,
			ImageURL:     "/images/editorial/p1_w001.png",
			AltText:      "PUMVE Panthera Boxy Heavyweight Tee",
			InDrop:       true,
			Variants: []seedVariant{
				{SKU: "PMV-PNT-BLK-S", Size: "S", Color: "Jet Black", Stock: 12},
				{SKU: "PMV-PNT-BLK-M", Size: "M", Color: "Jet Black", Stock: 18},
				{SKU: "PMV-PNT-BLK-L", Size: "L", Color: "Jet Black", Stock: 0},
				{SKU: "PMV-PNT-BLK-XL", Size: "XL", Color: "Jet Black", Stock: 6},
			},
		},
		{
			Slug:                  "monolith-fleece-hoodie-ash",
			CategorySlug:          "baju",
			Name:                  "PUMVE Monolith Fleece Hoodie — Charcoal Ash",
			Description:           "Hoodie oversized berlapis French Terry heavyweight 420 GSM tanpa drawstring untuk garis leher bersih minimalis.",
			Gender:                "UNISEX",
			CuttingType:           "OVERSIZED",
			MaterialInfo:          "100% Cotton Heavy French Terry 420 GSM",
			SizeChart:             hoodieChart,
			SizeChartTemplateName: "Atasan Oversized / Jaket",
			BasePrice:             549000,
			WeightGram:   780,
			ImageURL:     "/images/editorial/p2_w001.png",
			AltText:      "PUMVE Monolith Fleece Hoodie",
			InDrop:       true,
			Variants: []seedVariant{
				{SKU: "PMV-MNL-ASH-S", Size: "S", Color: "Charcoal Ash", Stock: 4},
				{SKU: "PMV-MNL-ASH-M", Size: "M", Color: "Charcoal Ash", Stock: 8},
				{SKU: "PMV-MNL-ASH-L", Size: "L", Color: "Charcoal Ash", Stock: 3},
				{SKU: "PMV-MNL-ASH-XL", Size: "XL", Color: "Charcoal Ash", Stock: 2},
			},
		},
		{
			Slug:                  "obsidian-utility-baggy-cargo-pants",
			CategorySlug:          "celana",
			Name:                  "PUMVE Obsidian Utility Baggy Cargo Pants",
			Description:           "Celana kargo siluet baggy bervolume dengan saku gusset tersembunyi.",
			Gender:                "MEN",
			CuttingType:           "BAGGY",
			MaterialInfo:          "Cotton Ripstop Twill 340 GSM • YKK Metal Hardware",
			SizeChart:             pantChart,
			SizeChartTemplateName: "Celana Wide / Baggy",
			BasePrice:             479000,
			WeightGram:   620,
			ImageURL:     "/images/editorial/p3_w001.png",
			AltText:      "PUMVE Obsidian Utility Baggy Cargo Pants",
			InDrop:       false,
			Variants: []seedVariant{
				{SKU: "PMV-CRG-OBS-S", Size: "S", Color: "Obsidian", Stock: 5},
				{SKU: "PMV-CRG-OBS-M", Size: "M", Color: "Obsidian", Stock: 9},
				{SKU: "PMV-CRG-OBS-L", Size: "L", Color: "Obsidian", Stock: 4},
				{SKU: "PMV-CRG-OBS-XL", Size: "XL", Color: "Obsidian", Stock: 0},
			},
		},
		{
			Slug:                  "alabaster-structural-longsleeve-bone",
			CategorySlug:          "baju",
			Name:                  "PUMVE Alabaster Structural Longsleeve — Bone",
			Description:           "Kaos lengan panjang potongan regular modern warna Warm Alabaster.",
			Gender:                "WOMEN",
			CuttingType:           "REGULAR",
			MaterialInfo:          "100% Cotton Combed 260 GSM • Raglan Stitch Detail",
			SizeChart:             teeChart,
			SizeChartTemplateName: "Kaos Boxy",
			BasePrice:             329000,
			WeightGram:   410,
			ImageURL:     "/images/editorial/p4_w001.png",
			AltText:      "PUMVE Alabaster Structural Longsleeve",
			InDrop:       true,
			Variants: []seedVariant{
				{SKU: "PMV-ALB-BNE-S", Size: "S", Color: "Bone", Stock: 7},
				{SKU: "PMV-ALB-BNE-M", Size: "M", Color: "Bone", Stock: 11},
				{SKU: "PMV-ALB-BNE-L", Size: "L", Color: "Bone", Stock: 6},
				{SKU: "PMV-ALB-BNE-XL", Size: "XL", Color: "Bone", Stock: 3},
			},
		},
		{
			Slug:                  "chapter-01-archive-boxy-tee-chalk",
			CategorySlug:          "baju",
			Name:                  "PUMVE Chapter-01 Archive Boxy Tee — Chalk",
			Description:           "Edisi terbatas Chapter-01 warna Chalk putih kapur dengan nomor seri tenun.",
			Gender:                "UNISEX",
			CuttingType:           "BOXY",
			MaterialInfo:          "100% Cotton Combed 280 GSM • Woven Archive Label",
			SizeChart:             teeChart,
			SizeChartTemplateName: "Kaos Boxy",
			BasePrice:             289000,
			WeightGram:   340,
			ImageURL:     "/images/editorial/p4_w001.png",
			AltText:      "PUMVE Chapter-01 Archive Boxy Tee Sold Out",
			InDrop:       false,
			Variants: []seedVariant{
				{SKU: "PMV-CH1-CHK-S", Size: "S", Color: "Chalk", Stock: 0},
				{SKU: "PMV-CH1-CHK-M", Size: "M", Color: "Chalk", Stock: 0},
				{SKU: "PMV-CH1-CHK-L", Size: "L", Color: "Chalk", Stock: 0},
				{SKU: "PMV-CH1-CHK-XL", Size: "XL", Color: "Chalk", Stock: 0},
			},
		},
		{
			Slug:                  "technical-overshirt-onyx",
			CategorySlug:          "baju",
			Name:                  "PUMVE Technical Overshirt — Onyx",
			Description:           "Luaran overshirt siluet oversized berbahan kanvas katun padat.",
			Gender:                "MEN",
			CuttingType:           "OVERSIZED",
			MaterialInfo:          "Heavy Brushed Cotton Canvas 320 GSM",
			SizeChart:             hoodieChart,
			SizeChartTemplateName: "Atasan Oversized / Jaket",
			BasePrice:             499000,
			WeightGram:   560,
			ImageURL:     "/images/editorial/p1_ov01.png",
			AltText:      "PUMVE Technical Overshirt — Onyx",
			InDrop:       false,
			Variants: []seedVariant{
				{SKU: "PMV-OVR-ONX-S", Size: "S", Color: "Onyx", Stock: 5},
				{SKU: "PMV-OVR-ONX-M", Size: "M", Color: "Onyx", Stock: 10},
				{SKU: "PMV-OVR-ONX-L", Size: "L", Color: "Onyx", Stock: 7},
				{SKU: "PMV-OVR-ONX-XL", Size: "XL", Color: "Onyx", Stock: 2},
			},
		},
		{
			Slug:                  "pleated-wide-trousers-slate-noir",
			CategorySlug:          "celana",
			Name:                  "PUMVE Pleated Wide Trousers — Slate Noir",
			Description:           "Celana lipit depan ganda berpotongan baggy jatuhan rapi editorial.",
			Gender:                "UNISEX",
			CuttingType:           "BAGGY",
			MaterialInfo:          "Wool-Blend Twill 290 GSM • Double Front Pleats",
			SizeChart:             pantChart,
			SizeChartTemplateName: "Celana Wide / Baggy",
			BasePrice:             459000,
			WeightGram:   520,
			ImageURL:     "/images/editorial/p3_w001.png",
			AltText:      "PUMVE Pleated Wide Trousers",
			InDrop:       false,
			Variants: []seedVariant{
				{SKU: "PMV-PLT-SNR-S", Size: "S", Color: "Slate Noir", Stock: 6},
				{SKU: "PMV-PLT-SNR-M", Size: "M", Color: "Slate Noir", Stock: 12},
				{SKU: "PMV-PLT-SNR-L", Size: "L", Color: "Slate Noir", Stock: 8},
				{SKU: "PMV-PLT-SNR-XL", Size: "XL", Color: "Slate Noir", Stock: 4},
			},
		},
		{
			Slug:                  "studio-straight-tailored-pant-onyx",
			CategorySlug:          "celana",
			Name:                  "PUMVE Studio Straight Tailored Pant — Onyx",
			Description:           "Celana lurus regular-fit berpinggang elastis tersembunyi.",
			Gender:                "WOMEN",
			CuttingType:           "REGULAR",
			MaterialInfo:          "Stretch Cotton Gabardine 270 GSM",
			SizeChart:             pantChart,
			SizeChartTemplateName: "Celana Wide / Baggy",
			BasePrice:             419000,
			WeightGram:   460,
			ImageURL:     "/images/editorial/p2_ov01.png",
			AltText:      "PUMVE Studio Straight Tailored Pant — Onyx",
			InDrop:       false,
			Variants: []seedVariant{
				{SKU: "PMV-STR-ONX-S", Size: "S", Color: "Onyx", Stock: 9},
				{SKU: "PMV-STR-ONX-M", Size: "M", Color: "Onyx", Stock: 14},
				{SKU: "PMV-STR-ONX-L", Size: "L", Color: "Onyx", Stock: 5},
				{SKU: "PMV-STR-ONX-XL", Size: "XL", Color: "Onyx", Stock: 0},
			},
		},
	}

	// 3b. Seed Size Chart Templates (4 template siap pakai)
	templateSeeds := []struct {
		Name    string
		Notes   string
		Columns []string
		Rows    [][]string
	}{
		{
			Name:    "Kaos Boxy",
			Notes:   "Toleransi jahitan 1–2 cm. Pengukuran dilakukan dalam posisi datar.",
			Columns: []string{"Ukuran", "Lebar Dada (cm)", "Panjang Badan (cm)", "Panjang Lengan (cm)"},
			Rows: [][]string{
				{"S", "56", "68", "22"},
				{"M", "59", "71", "23"},
				{"L", "62", "74", "24"},
				{"XL", "65", "77", "25"},
			},
		},
		{
			Name:    "Atasan Oversized / Jaket",
			Notes:   "Potongan bahu jatuh untuk siluet oversized & outerwear. Toleransi jahitan 1–2 cm.",
			Columns: []string{"Ukuran", "Lebar Dada (cm)", "Panjang Badan (cm)", "Panjang Lengan (cm)"},
			Rows: [][]string{
				{"S", "60", "69", "60"},
				{"M", "63", "72", "61"},
				{"L", "66", "75", "63"},
				{"XL", "69", "78", "64"},
			},
		},
		{
			Name:    "Celana Wide / Baggy",
			Notes:   "Lebar pinggang diukur datar (kalikan dua untuk lingkar penuh). Toleransi jahitan 1–2 cm.",
			Columns: []string{"Ukuran", "Lebar Pinggang (cm)", "Panjang Luar (cm)", "Inseam (cm)"},
			Rows: [][]string{
				{"S", "38", "101", "71"},
				{"M", "40", "103", "72"},
				{"L", "42", "105", "73"},
				{"XL", "45", "107", "74"},
			},
		},
		{
			Name:    "Topi / All Size",
			Notes:   "Dilengkapi strap belakang adjustable untuk lingkar kepala dewasa.",
			Columns: []string{"Ukuran", "Lingkar Kepala (cm)", "Kedalaman Crown (cm)", "Panjang Visor (cm)"},
			Rows: [][]string{
				{"ALL SIZE", "55–61", "11.5", "7"},
			},
		},
	}

	tmplIDs := make(map[string]string, len(templateSeeds))
	for _, tmpl := range templateSeeds {
		colsJSON, _ := json.Marshal(tmpl.Columns)
		rowsJSON, _ := json.Marshal(tmpl.Rows)
		var tmplID string
		err := tx.QueryRow(ctx, `
			INSERT INTO size_chart_templates (name, notes, columns_json, rows_json)
			VALUES ($1, $2, $3::jsonb, $4::jsonb)
			ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
			RETURNING id::text
		`, tmpl.Name, tmpl.Notes, string(colsJSON), string(rowsJSON)).Scan(&tmplID)
		if err != nil {
			return fmt.Errorf("seed size chart template %s: %w", tmpl.Name, err)
		}
		tmplIDs[tmpl.Name] = tmplID
	}

	var dropProductIDs []string
	for _, p := range products {
		chartJSON, err := json.Marshal(p.SizeChart)
		if err != nil {
			return err
		}
		var tmplPtr *string
		if tid, ok := tmplIDs[p.SizeChartTemplateName]; ok && tid != "" {
			tmplPtr = &tid
		}
		var prodID string
		err = tx.QueryRow(ctx, `
			INSERT INTO products (
				category_id, name, slug, description, gender, cutting_type,
				material_info, size_chart_json, size_chart_template_id, base_price, weight_gram, is_active
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, TRUE)
			ON CONFLICT (slug) DO UPDATE SET
				name = EXCLUDED.name,
				size_chart_template_id = COALESCE(products.size_chart_template_id, EXCLUDED.size_chart_template_id)
			RETURNING id::text
		`, catIDs[p.CategorySlug], p.Name, p.Slug, p.Description, p.Gender, p.CuttingType,
			p.MaterialInfo, string(chartJSON), tmplPtr, p.BasePrice, p.WeightGram).Scan(&prodID)
		if err != nil {
			return fmt.Errorf("seed product %s: %w", p.Slug, err)
		}

		if p.InDrop {
			dropProductIDs = append(dropProductIDs, prodID)
		}

		var imgCount int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM product_images WHERE product_id = $1`, prodID).Scan(&imgCount); err != nil {
			return err
		}
		if imgCount == 0 {
			_, err = tx.Exec(ctx, `
				INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order)
				VALUES ($1, $2, $3, TRUE, 1)
			`, prodID, p.ImageURL, p.AltText)
			if err != nil {
				return fmt.Errorf("seed image %s: %w", p.Slug, err)
			}
		}

		for _, v := range p.Variants {
			_, err = tx.Exec(ctx, `
				INSERT INTO product_variants (product_id, sku_code, size, color_name, stock_qty)
				VALUES ($1, $2, $3, $4, $5)
				ON CONFLICT (sku_code) DO NOTHING
			`, prodID, v.SKU, v.Size, v.Color, v.Stock)
			if err != nil {
				return fmt.Errorf("seed variant %s: %w", v.SKU, err)
			}
		}
	}

	// 4. Seed Editorial Banners
	_, _ = tx.Exec(ctx, `
		UPDATE editorial_banners
		SET title = 'Koleksi Terbaru',
		    subtitle = 'Rilis resmi langsung dari studio PUMVE. Siluet monokrom heavyweight dengan konstruksi garmen presisi.',
		    cta_label = 'PUMVE STUDIO INDONESIA',
		    updated_at = NOW()
		WHERE banner_type = 'HERO' AND subtitle = 'Direct-to-Consumer Release — 0% Marketplace Markup'
	`)
	var bannerCount int
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM editorial_banners`).Scan(&bannerCount); err != nil {
		return err
	}
	if bannerCount == 0 {
		banners := []struct {
			Title, Subtitle, Img, CtaLabel, CtaURL, Type string
			Sort                                         int
		}{
			{"Koleksi Terbaru", "Rilis resmi langsung dari studio PUMVE. Siluet monokrom heavyweight dengan konstruksi garmen presisi.", "/images/editorial/p1_w001.png", "PUMVE STUDIO INDONESIA", "/catalog", "HERO", 1},
			{"FIRST DROP 50% EXCLUSIVE", "Diskon 50% otomatis untuk 3 pembeli tercepat (Maks. 1 pcs/akun) berbasis waktu server.", "/images/editorial/p2_w001.png", "LIHAT KATALOG DROP", "/drops/chapter-01-obscura", "PROMO", 2},
			{"CHAPTER 02 // MONOLITH ARCHIVE — Q1 2027", "Rangkaian outerwear teknis 420 GSM & cargo modular edisi lanjutan.", "/images/editorial/p2_ov01.png", "LIHAT LOOKBOOK CH.01", "/lookbook", "UPCOMING", 3},
		}
		for _, b := range banners {
			_, err = tx.Exec(ctx, `
				INSERT INTO editorial_banners (
					title, subtitle, image_desktop_url, image_mobile_url,
					cta_label, cta_url, banner_type, sort_order, is_active
				) VALUES ($1, $2, $3, $3, $4, $5, $6, $7, TRUE)
			`, b.Title, b.Subtitle, b.Img, b.CtaLabel, b.CtaURL, b.Type, b.Sort)
			if err != nil {
				return fmt.Errorf("seed banner: %w", err)
			}
		}
	}

	// 5. Seed Active First-Drop Campaign
	now := time.Now().UTC()
	var dropID string
	err = tx.QueryRow(ctx, `
		INSERT INTO drop_campaigns (
			title, slug, poster_url, banner_url, description,
			launch_at, ends_at, discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
		) VALUES (
			'CHAPTER 01 — OBSCURA FIRST DROP',
			'chapter-01-obscura',
			'/images/editorial/p1_w001.png',
			'/images/editorial/p2_w001.png',
			'Perilisan perdana PUMVE D2C Indonesia. Tiga pembeli pertama selama periode drop otomatis memperoleh potongan 50% untuk 1 artikel eligible saat checkout.',
			$1, $2, 50, 3, 3, 1, TRUE
		)
		ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title
		RETURNING id::text
	`, now.Add(-1*time.Hour), now.Add(72*time.Hour)).Scan(&dropID)
	if err != nil {
		return fmt.Errorf("seed drop campaign: %w", err)
	}

	for _, pid := range dropProductIDs {
		_, err = tx.Exec(ctx, `
			INSERT INTO drop_campaign_products (drop_campaign_id, product_id)
			VALUES ($1, $2)
			ON CONFLICT (drop_campaign_id, product_id) DO NOTHING
		`, dropID, pid)
		if err != nil {
			return fmt.Errorf("seed drop product: %w", err)
		}
	}

	// 6. Seed Lookbook Editorial Posts (3 artikel awal)
	lookbookSeeds := []struct {
		Title, Slug, Tag, Cover, Excerpt, Content string
		HoursAgo                                  int
	}{
		{
			Title:    "Membedah Kain Heavyweight Cotton 280 GSM PUMVE",
			Slug:     "membedah-kain-heavyweight-cotton-280-gsm-pumve",
			Tag:      "MATERIAL",
			Cover:    "/images/editorial/p1_ov01.png",
			Excerpt:  "Mengapa gramasi 280 GSM hingga French Terry 420 GSM dipilih di studio PUMVE untuk mempertahankan struktur siluet monokrom sepanjang hari.",
			Content:  "Setiap rilisan PUMVE berangkat dari satu pertanyaan mendasar: bagaimana sebuah kaos atau hoodie mampu berdiri kokoh membentuk siluet arsitektural tanpa terasa kaku saat dipakai di iklim tropis Indonesia.\n\nKami menguji belasan rajutan cotton combed sebelum mengunci spesifikasi 280 GSM untuk lini tee dan 420 GSM French Terry untuk seri outerwear. Kerapatan benang yang tinggi menghasilkan jatuhan kain yang bersih, kerah rib 3cm yang tahan melar, serta tekstur permukaan matte yang menyerap warna Jet Black dan Bone secara merata.\n\nMelalui model Direct-to-Consumer (D2C) langsung dari studio produksi PUMVE, seluruh investasi material tersebut bisa dihadirkan tanpa markup perantara ritel.",
			HoursAgo: 48,
		},
		{
			Title:    "Chapter 01: Obscura — Di Balik Siluet Monokrom Vol. 01",
			Slug:     "chapter-01-obscura-di-balik-siluet-monokrom-vol-01",
			Tag:      "VOL. 01",
			Cover:    "/images/editorial/p1_w001.png",
			Excerpt:  "Catatan studio mengenai lahirnya koleksi perdana Chapter 01 Obscura, palet Obsidian–Alabaster, dan konsep First-Drop 50% berbasis waktu server.",
			Content:  "Chapter 01: Obscura adalah pernyataan awal PUMVE tentang kesederhanaan yang terukur. Alih-alih mengandalkan grafis berlebihan, koleksi Volume 01 memusatkan perhatian pada proporsi bahu, panjang badan yang seimbang, dan konstruksi jahitan presisi.\n\nSeluruh artikel dirancang dengan pendekatan unisex agar mudah dipadupadankan lintas gender dan postur tubuh. Dari Panthera Heavyweight Tee hingga Obsidian Utility Cargo Pants, setiap potongan menyatu dalam satu bahasa visual monokrom.\n\nUntuk merayakan peluncuran perdana, program First-Drop membuka kuota khusus 50% bagi tiga pembeli tercepat dengan validasi stok atomik langsung di server PUMVE.",
			HoursAgo: 24,
		},
		{
			Title:    "Teaser Artikel Mendatang: Outer & Headwear Series",
			Slug:     "teaser-artikel-mendatang-outer-headwear-series",
			Tag:      "UPCOMING",
			Cover:    "/images/editorial/p2_ov01.png",
			Excerpt:  "Intipan pengembangan lini Jaket teknis dan Topi struktural yang segera melengkapi arsip Chapter 02 PUMVE.",
			Content:  "Menyusul respons positif terhadap Chapter 01 Obscura, tim desain PUMVE tengah menyelesaikan tahap uji pola untuk ekspansi kategori Jaket dan Topi pada rilisan berikutnya.\n\nSeri Outer akan memadukan kanvas katun brushed water-repellent dengan perangkat keras logam YKK berwarna gelap, sementara lini Headwear mengadaptasi panel 6-konstruksi dengan bordir tonal minimalis.\n\nPantau terus kanal Lookbook dan First-Drop PUMVE untuk tanggal peluncuran resmi serta alokasi kuota rilisan perdananya.",
			HoursAgo: 6,
		},
	}

	for _, post := range lookbookSeeds {
		pubAt := now.Add(-time.Duration(post.HoursAgo) * time.Hour)
		_, err = tx.Exec(ctx, `
			INSERT INTO lookbook_posts (title, slug, tag, cover_image_url, excerpt, content, is_published, published_at)
			VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7)
			ON CONFLICT (slug) DO NOTHING
		`, post.Title, post.Slug, post.Tag, post.Cover, post.Excerpt, post.Content, pubAt)
		if err != nil {
			return fmt.Errorf("seed lookbook post %s: %w", post.Slug, err)
		}
	}

	return tx.Commit(ctx)
}
