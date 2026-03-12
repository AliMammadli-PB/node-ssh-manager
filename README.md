# node-ssh-manager

Web tabanlı SSH ve MySQL bağlantı yöneticisi. Tarayıcıdan sunuculara bağlanın, canlı terminal kullanın, favori komutları tek tıkla çalıştırın.

**Repo:** [github.com/AliMammadli-PB/node-ssh-manager](https://github.com/AliMammadli-PB/node-ssh-manager)

---

## Kurulum

```bash
git clone https://github.com/AliMammadli-PB/node-ssh-manager.git
cd node-ssh-manager
npm install
npm start
```

Tarayıcıda **http://localhost:3847** adresini açın.

---

## Önemli: Veritabanı

- **`data/` klasörü ve veritabanı dosyası repoda yok** (güvenlik için `.gitignore` ile hariç tutulur).
- İlk çalıştırmada uygulama kendi `data/app.db` dosyasını oluşturur.
- **Kendi bağlantılarınızı** arayüzden “Yeni bağlantı” ile ekleyin; host, kullanıcı, şifre sadece sizin bilgisayarınızda kalır.

---

## Neler Yapabilirsiniz?

| Özellik | Açıklama |
|--------|----------|
| **SSH bağlantısı** | Kaydettiğiniz sunuculara tek tıkla bağlanın, tarayıcıda canlı terminal kullanın. |
| **MySQL bağlantısı** | Uzaktaki MySQL’e bağlanıp SQL yazın, sonuçları tablo halinde görün. |
| **İki panel** | Aynı anda iki farklı bağlantı açın (sol ve sağ terminal). |
| **Favori komutlar** | Sık kullandığınız komutları kaydedin; tek tıkla bağlanıp komutu çalıştırın (örn. `pm2 restart all`). |
| **Otomatik dizin** | SSH’da bağlanınca belirttiğiniz dizine (örn. `/var/www/proje`) otomatik `cd` yapılır. |
| **Ctrl+C** | Log/komuttan çıkmak için terminalde Ctrl+C veya “Ctrl+C” butonunu kullanın. |
| **Tam ekran** | Paneldeki ⛶ ile terminali tam ekran yapın; Escape ile çıkın. |
| **Renkli çıktı** | PM2, npm vb. renkli çıktıları CMD/terminal gibi görüntüleyin (kırmızı/yeşil vb.). |
| **Kısayol paneli** | Sağdaki “Kısayollar” panelinden Ctrl+C, Ctrl+V vb. açıklamalarını okuyun, arama yapın. |
| **Çok dil** | Türkçe, İngilizce, Almanca, Arapça, Farsça, Azerice, Rusça arayüz desteği. |

---

## Kullanım

1. **Bağlantı ekleme:** Sol menüden “+ Yeni bağlantı” → SSH veya MySQL seçin, host, port, kullanıcı, şifre girin.  
   - SSH’da otomatik `cd` için **Ek (JSON)** alanına örn. `{"initialCd": "/var/www/projem"}` yazın.  
   - MySQL’de veritabanı için `{"database": "veritabani_adi"}` yazın.

2. **Bağlanma:** Üstteki listeden bağlantıyı seçip “Bağlan” deyin veya sol menüdeki bağlantıya tıklayın.

3. **Favori komut:** Bağlantı satırındaki “+” ile etiket ve komut ekleyin; listeden tek tıkla çalıştırın.

4. **Dil:** Sağ üstteki dil seçiciden arayüz dilini değiştirin.

5. **Kısayollar:** “⌨ Kısayollar” butonu ile sağ paneli açın; Ctrl+C, Ctrl+V vb. ne işe yarar görebilirsiniz.

---

## Komutlar

| Komut | Açıklama |
|-------|----------|
| `npm install` | Bağımlılıkları yükler. |
| `npm start` | Sunucuyu başlatır (varsayılan port: 3847). |
| `npm run build` | Build adımı (bu projede ek işlem yok). |
| `npm test` | Playwright ile E2E testlerini çalıştırır (sunucu otomatik başlar). |

---

## Güvenlik

- Bağlantı bilgileri ve şifreler **yerel SQLite** dosyasında (`data/app.db`) düz metin saklanır.
- **Sadece güvendiğiniz ortamda (örn. kendi bilgisayarınız, localhost) kullanın.**
- `data/` klasörünü asla paylaşmayın veya Git’e eklemeyin (zaten `.gitignore` ile hariçtir).

---

## Teknolojiler

- **Backend:** Node.js, Express, WebSocket (ws), ssh2, mysql2, better-sqlite3  
- **Frontend:** Vanilla HTML/CSS/JS, çok dilli arayüz (i18n)  
- **Test:** Playwright (E2E)

---

## Lisans

MIT — İstediğiniz gibi kullanabilir ve değiştirebilirsiniz.
