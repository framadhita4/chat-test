# Dokumentasi Backend AI Chat — Ken Konveksi

Dokumentasi ini ditujukan bagi tim **Frontend (FE)** untuk mengintegrasikan UI chat, manajemen state memori percakapan, _order draft_, _streaming response_, serta _generative UI cards_ dengan backend AI Chat pada proyek ini.

---

## Daftar Isi

1. [Arsitektur & Tech Stack Backend](#1-arsitektur--tech-stack-backend)
2. [Environment Variables](#2-environment-variables)
3. [Daftar Endpoint API](#3-daftar-endpoint-api)
   - [`GET /api/health`](#31-get-apihealth)
   - [`POST /api/chat`](#32-post-apichat)
4. [Protokol Streaming & Format `UIMessage`](#4-protokol-streaming--format-uimessage)
5. [Kontrak Guardrail (Filter Topik)](#5-kontrak-guardrail-filter-topik)
6. [Kontrak Smart Memory Management (FE ↔ BE)](#6-kontrak-smart-memory-management-fe--be)
7. [Kontrak Order Draft & Alur Pemesanan WhatsApp](#7-kontrak-order-draft--alur-pemesanan-whatsapp)
8. [Skema AI Tools & Payload Generative UI](#8-skema-ai-tools--payload-generative-ui)
   - [`searchKnowledgeBase`](#81-searchknowledgebase)
   - [`getKonveksiCatalog`](#82-getkonveksicatalog)
   - [`calculateKonveksiQuote`](#83-calculatekonveksiquote)
   - [`prepareKonveksiOrder`](#84-preparekonveksiorder)
9. [Referensi Enum & Data Katalog](#9-referensi-enum--data-katalog)
10. [Contoh Integrasi Frontend](#10-contoh-integrasi-frontend)
11. [Catatan Penting untuk FE](#11-catatan-penting-untuk-fe)

---

## 1. Arsitektur & Tech Stack Backend

Backend berjalan di atas **Next.js App Router (`16.4.6`)** menggunakan **Vercel AI SDK (`ai` `^7.0.181`)** dan **OpenAI (`@ai-sdk/openai`)**.

Alur pemrosesan pada setiap request `POST /api/chat`:

```text
Request FE (messages, orderDraft, memoryState)
   │
   ▼
[1] Validasi ENV & Payload JSON
   │
   ▼
[2] Guardrail Gate (src/lib/ai/guardrails.ts)
   ├─ Stage 1 (0 token, deterministik): gibberish, prompt injection, sapaan, tombol konfirmasi quote, format WA/ukuran
   └─ Stage 2 (LLM classifier): cek relevansi topik konveksi
   │
   ├─ Jika ditolak ──▶ Stream pesan penolakan + messageMetadata.guardrailRejected = true (tanpa panggil RAG/Tools)
   │
   ▼ Jika lolos
[3] Smart Memory Management (src/lib/ai/memory.ts)
   ├─ Filter pesan yang ditolak guardrail
   ├─ Ringkas giliran lama + ekstrak fakta deterministik
   ├─ Prune reasoning & payload tool lama
   └─ Kirim transient data chunk `data-memory` ke FE
   │
   ▼
[4] Main LLM Pipeline (streamText, gpt-4o-mini, maxOutputTokens: 1000, max steps: 8)
   └─ Tool calls opsional: searchKnowledgeBase (RAG), getKonveksiCatalog, calculateKonveksiQuote, prepareKonveksiOrder
   │
   ▼
UI Message Stream Response (SSE) ke FE
```

File backend utama:

- Route chat: `src/app/api/chat/route.ts` (`maxDuration = 60` detik)
- Route health: `src/app/api/health/route.ts`
- Model & OpenAI config: `src/lib/ai/openai.ts`
- Guardrails: `src/lib/ai/guardrails.ts`
- Smart Memory: `src/lib/ai/memory.ts`
- AI Tools: `src/lib/ai/tools.ts`
- Katalog, kalkulator harga & format WA: `src/lib/konveksi/catalog.ts`
- RAG Vector Store (Pinecone / Local JSON fallback): `src/lib/rag/index.ts`

---

## 2. Environment Variables

Variabel konfigurasi di `.env.local` (referensi `.env.example`):

| Variable                    | Wajib | Default                  | Keterangan                                                                                                                          |
| --------------------------- | ----- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`            | Ya    | -                        | API key OpenAI. Jika kosong, `POST /api/chat` mengembalikan HTTP `500`.                                                             |
| `OPENAI_EMBEDDING_MODEL`    | Tidak | `text-embedding-3-small` | Model embedding untuk RAG.                                                                                                          |
| `OPENAI_CHAT_MODEL`         | Tidak | `gpt-4o-mini`            | Tercantum di `.env.example`, namun saat ini `src/lib/ai/openai.ts` menggunakan konstanta `CHAT_MODEL_ID = "gpt-4o-mini"`.           |
| `NEXT_PUBLIC_KONVEKSI_NAME` | Tidak | `Ken Konveksi`           | Nama brand konveksi.                                                                                                                |
| `NEXT_PUBLIC_KONVEKSI_CITY` | Tidak | `Bandung & Jabodetabek`  | Lokasi/kota layanan.                                                                                                                |
| `KONVEKSI_WHATSAPP_NUMBER`  | Tidak | `6281234567890`          | Nomor WA admin (prioritas utama di server, dinormalisasi ke format `62...`).                                                        |
| `NEXT_PUBLIC_KONVEKSI_WA`   | Tidak | `6281234567890`          | Fallback nomor WA admin jika `KONVEKSI_WHATSAPP_NUMBER` tidak diisi.                                                                |
| `PINECONE_API_KEY`          | Tidak | -                        | Jika diisi bersama `PINECONE_INDEX`, RAG memakai Pinecone; jika tidak, fallback ke `LocalVectorStore` (`data/knowledge-base.json`). |
| `PINECONE_INDEX`            | Tidak | -                        | Nama index Pinecone (dimension `1536`, metric `cosine` untuk `text-embedding-3-small`).                                             |
| `PINECONE_NAMESPACE`        | Tidak | `rag-docs`               | Namespace Pinecone.                                                                                                                 |
| `PINECONE_HOST`             | Tidak | -                        | Host Pinecone opsional untuk skip lookup `describeIndex`.                                                                           |

---

## 3. Daftar Endpoint API

> **Swagger UI & OpenAPI Spec**:
> - Swagger UI interaktif: `GET /swagger`
> - OpenAPI 3.0.3 JSON live: `GET /api/openapi.json`
> - File OpenAPI statis (untuk import ke Postman/Insomnia/Swagger Editor): `docs/openapi.json`

### 3.1 `GET /api/health`

Digunakan FE saat inisialisasi untuk mengecek kesiapan konfigurasi AI, provider RAG, serta metadata bisnis (nama brand, kota, dan nomor WhatsApp admin).

- **Method**: `GET`
- **URL**: `/api/health`
- **Auth**: Tidak ada
- **Cache**: Dinamis (`connection()` dari `next/server`, tidak di-cache statis)

#### Response `200 OK`

```json
{
  "openaiConfigured": true,
  "pineconeConfigured": false,
  "vectorProvider": "local",
  "pineconeIndex": null,
  "pineconeNamespace": null,
  "defaultChatModel": "gpt-4o-mini",
  "embeddingModel": "text-embedding-3-small",
  "konveksiBrandName": "Ken Konveksi",
  "konveksiCity": "Bandung & Jabodetabek",
  "konveksiWhatsapp": "6281234567890",
  "smartMemoryEnabled": true,
  "guardrailsEnabled": true
}
```

| Field                | Tipe                    | Keterangan                                                  |
| -------------------- | ----------------------- | ----------------------------------------------------------- |
| `openaiConfigured`   | `boolean`               | Status ketersediaan `OPENAI_API_KEY`.                       |
| `pineconeConfigured` | `boolean`               | `true` jika `PINECONE_API_KEY` dan `PINECONE_INDEX` terisi. |
| `vectorProvider`     | `"pinecone" \| "local"` | Provider RAG aktif.                                         |
| `pineconeIndex`      | `string \| null`        | Nama index Pinecone atau `null`.                            |
| `pineconeNamespace`  | `string \| null`        | Namespace Pinecone jika aktif, selain itu `null`.           |
| `defaultChatModel`   | `string`                | ID model chat aktif (`"gpt-4o-mini"`).                      |
| `embeddingModel`     | `string`                | ID model embedding aktif.                                   |
| `konveksiBrandName`  | `string`                | Nama brand untuk header/UI FE.                              |
| `konveksiCity`       | `string`                | Area layanan konveksi.                                      |
| `konveksiWhatsapp`   | `string`                | Nomor WA admin ternormalisasi (`62...`).                    |
| `smartMemoryEnabled` | `boolean`               | Selalu `true`.                                              |
| `guardrailsEnabled`  | `boolean`               | Selalu `true`.                                              |

---

### 3.2 `POST /api/chat`

Endpoint utama percakapan AI dengan dukungan _streaming_, _tool calling_, _RAG_, _guardrails_, dan _smart memory_.

- **Method**: `POST`
- **URL**: `/api/chat`
- **Content-Type**: `application/json`
- **Timeout (`maxDuration`)**: `60` detik

#### Request Body

```typescript
interface ChatRequestBody {
  messages: UIMessage[]; // Wajib, array tidak boleh kosong
  orderDraft?: Partial<KonveksiOrderDraft>; // Opsional, draft pesanan tersimpan di FE
  memoryState?: Partial<ConversationMemory> | null; // Opsional, state smart memory terakhir dari FE

  // Field tambahan standar dari DefaultChatTransport (@ai-sdk/react), opsional:
  id?: string;
  trigger?: string;
  messageId?: string;
}
```

Contoh minimal payload manual:

```json
{
  "messages": [
    {
      "id": "msg-1",
      "role": "user",
      "parts": [
        {
          "type": "text",
          "text": "Hitung estimasi 50 pcs kaos Combed 24s sablon DTF"
        }
      ]
    }
  ],
  "orderDraft": {},
  "memoryState": null
}
```

#### Error Responses

| Status                      | Kondisi                            | Contoh Body                                                                                                         |
| --------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `400 Bad Request`           | Body bukan JSON valid              | `{ "error": "Payload JSON tidak valid." }`                                                                          |
| `400 Bad Request`           | `messages` bukan array atau kosong | `{ "error": "Field `messages` harus berupa array yang tidak kosong." }`                                             |
| `500 Internal Server Error` | `OPENAI_API_KEY` belum diisi       | `{ "error": "OPENAI_API_KEY belum dikonfigurasi. Salin .env.example ke .env.local lalu isi OPENAI_API_KEY Anda." }` |

#### Success Response (`200 OK`)

Mengembalikan **AI SDK UI Message Stream** (`createUIMessageStreamResponse`), yaitu stream **Server-Sent Events (`text/event-stream`)** yang kompatibel langsung dengan `useChat` + `DefaultChatTransport` dari `@ai-sdk/react`.

---

## 4. Protokol Streaming & Format `UIMessage`

Jika FE menggunakan `@ai-sdk/react` (`useChat` + `DefaultChatTransport`), parsing stream ditangani otomatis oleh SDK. Jika FE membuat client HTTP/SSE custom, berikut struktur data yang dikirim oleh backend:

### Tipe `parts` pada `UIMessage` Assistant

1. **`text`**
   ```typescript
   {
     type: "text";
     text: string;
     state?: "streaming" | "done";
   }
   ```
2. **`reasoning`** (aktif karena `sendReasoning: true`)
   ```typescript
   {
     type: "reasoning";
     text: string;
     state?: "streaming" | "done";
   }
   ```
3. **`source-url` / `source-document`** (aktif karena `sendSources: true`)
   - Sumber referensi dokumen jika dikirim oleh stream.
4. **Tool UI Parts** (`type: "tool-<toolName>"`, mis. `"tool-calculateKonveksiQuote"`)
   ```typescript
   {
     type: "tool-searchKnowledgeBase" | "tool-getKonveksiCatalog" | "tool-calculateKonveksiQuote" | "tool-prepareKonveksiOrder";
     toolCallId: string;
     state: "input-streaming" | "input-available" | "output-available" | "output-error";
     input?: unknown;
     output?: unknown;
     errorText?: string;
   }
   ```
5. **Transient Data Part (`data-memory`)**
   Dikirim di awal stream normal (bukan saat ditolak guardrail):
   ```json
   {
     "type": "data-memory",
     "data": { "...ConversationMemory..." },
     "transient": true
   }
   ```
   Karena `transient: true`, chunk ini tidak otomatis masuk ke `message.parts`, melainkan diterima melalui callback `onData` di `useChat` (atau event SSE `data-memory`).

---

## 5. Kontrak Guardrail (Filter Topik)

Backend menjalankan **Guardrail Gate** sebelum memanggil RAG, tools, atau model utama.

### Kategori Guardrail (`GuardrailCategory`)

- `"konveksi_inquiry"` (diizinkan)
- `"order_data"` (diizinkan)
- `"greeting_or_closing"` (diizinkan)
- `"off_topic"` (ditolak)
- `"prompt_injection"` (ditolak)
- `"spam_or_gibberish"` (ditolak)

### Perilaku saat Ditolak (`guardrail.allowed === false`)

Stream tetap sukses (`200 OK`), tetapi hanya mengirim pesan penolakan sopan beserta `messageMetadata`:

```typescript
interface GuardrailMessageMetadata {
  guardrailRejected?: boolean;
  guardrailCategory?: "off_topic" | "prompt_injection" | "spam_or_gibberish";
  guardrailReason?: string;
}
```

### Kewajiban FE untuk Pesan Ditolak

1. **Tampilkan badge/penanda visual** bila `(message.metadata as GuardrailMessageMetadata)?.guardrailRejected === true`.
2. **Sembunyikan tombol Regenerate** pada pesan yang ditolak guardrail.
3. **Filter sebelum mengirim ulang `messages` ke backend** (lihat implementasi `filterValidMessagesForWire` di `src/components/chat/chat-workspace.tsx`): hapus pesan assistant yang memiliki `guardrailRejected: true` **beserta** 1 pesan user tepat sebelumnya agar noise off-topic tidak membebani konteks token.

### Bypass Deterministik (0 Token)

Beberapa pola pesan user otomatis lolos Stage 1 tanpa biaya LLM classifier:

- Sapaan/penutup singkat (`halo`, `pagi`, `makasih`, `siap min`, dll.).
- Pesan yang diawali prefix tombol konfirmasi quote dari UI:
  `"Saya setuju dengan estimasi tersebut ("`
- Input nomor HP Indonesia (`08...` / `+628...`) atau rincian ukuran (`M: 10, L: 15`) saat sudah ada konteks order aktif.

---

## 6. Kontrak Smart Memory Management (FE ↔ BE)

Agar percakapan panjang tetap hemat token, backend mengelola memori secara _stateless_ melalui token state yang disimpan di FE (mis. `localStorage`).

### Struktur `ConversationMemory`

```typescript
export interface MemoryStats {
  originalEstimatedTokens: number;
  optimizedEstimatedTokens: number;
  savedTokens: number;
  compactedTurns: number;
  recentMessagesKept: number;
}

export interface ConversationMemory {
  summary: string;
  compactedMessageCount: number;
  lastCompactedMessageId: string | null;
  compactedOriginalTokens: number;
  keyFacts: string[];
  stats: MemoryStats;
}
```

### Siklus Kerja FE ↔ BE

1. **FE membaca** `memoryState` dari `localStorage` (mis. key `ken-konveksi:memory-state:v1`).
2. **Optimasi payload request (watermark slicing)**:
   Jika `memoryState?.lastCompactedMessageId` ditemukan di daftar pesan valid (dan bukan pesan terakhir), FE cukup mengirim slice setelah ID tersebut:
   ```ts
   const idx = validMessages.findIndex(
     (m) => m.id === currentMemory.lastCompactedMessageId,
   );
   const wireMessages =
     idx !== -1 && idx < validMessages.length - 1
       ? validMessages.slice(idx + 1)
       : validMessages;
   ```
   _(Catatan: mengirim array penuh tetap aman karena backend juga mengecek watermark `lastCompactedMessageId`, namun slicing di FE menghemat bandwidth)._
3. **BE memproses** compaction (menyimpan `RECENT_WINDOW_MESSAGES = 6` pesan terakhir secara utuh, merangkum pesan lama bila `>= 4` pesan atau `>= 550` estimasi token, pruning tool call lama, batas aktif `2800` token).
4. **BE mengirim** `ConversationMemory` terbaru lewat transient chunk `type: "data-memory"`.
5. **FE menyimpan** `dataPart.data` ke `localStorage`, dan bisa menampilkan badge penghematan token dari `memoryState.stats`.
6. Saat user menekan **Reset Percakapan**, FE wajib menghapus `memoryState`, `orderDraft`, dan `chatHistory` dari state & `localStorage`.

---

## 7. Kontrak Order Draft & Alur Pemesanan WhatsApp

Backend bersifat _stateless_, sehingga data pesanan pelanggan yang sudah terkumpul selama chat disimpan oleh FE sebagai `orderDraft` (`localStorage`) dan dikirim ulang pada setiap request `POST /api/chat`.

### Tipe `KonveksiOrderDraft`

```typescript
export interface KonveksiOrderDraft {
  orderCode?: string;
  customerName: string;
  organization?: string;
  customerWhatsapp: string;
  productName: string;
  fabricName?: string;
  color?: string;
  quantity: number;
  sizeBreakdownText?: string;
  printMethod?: string;
  designNotes?: string;
  shippingAddress?: string;
  deadlineDate?: string;
  notes?: string;
  estimatedTotal?: number;
  estimatedDp?: number;
  estimatedDays?: string;
}
```

### Cara FE Mengupdate `orderDraft`

Setelah streaming selesai, FE dapat mengekstrak & menggabungkan (`mergeOrderDraft`, hanya menimpa nilai string non-kosong atau angka `> 0`) dari output tool di `messages`:

1. Dari `tool-calculateKonveksiQuote` (`state === "output-available"`):
   `productName`, `fabricName`, `printMethod` (`printMethodName`), `quantity`, `sizeBreakdownText` (`sizeBreakdownSummary`), `estimatedTotal` (`totalPrice`), `estimatedDp` (`dpAmount`), `estimatedDays` (`"${estimatedDaysMin}–${estimatedDaysMax} hari kerja"`).
2. Dari `tool-prepareKonveksiOrder` (`state === "output-available"`):
   Gabungkan seluruh `output.orderDraft`.

### Field Wajib untuk Siap Kirim ke WhatsApp (`readyToSend: true`)

Backend memvalidasi 6 field wajib di `prepareKonveksiOrder`:

1. `customerName` (minimal 2 karakter)
2. `customerWhatsapp` (minimal 8 digit angka)
3. `productName` (minimal 2 karakter)
4. `quantity` (`>= 1`)
5. `sizeBreakdownText` (tidak kosong)
6. `shippingAddress` (minimal 5 karakter)

---

## 8. Skema AI Tools & Payload Generative UI

FE dapat merender status pipeline (dari `state` tool part) dan komponen kartu interaktif dari `output` tool yang memiliki `state === "output-available"`.

### 8.1 `searchKnowledgeBase`

Mencari dokumen panduan kain, sablon/bordir, jahitan, size chart, diskon, pembayaran, garansi, dan SOP dari Vector Store (Pinecone atau Local JSON).

- **Part type**: `"tool-searchKnowledgeBase"`
- **Input**:
  ```typescript
  {
    query: string; // min 2 karakter
    topK?: number; // int 1..8, default 4
  }
  ```
- **Output**:
  ```typescript
  {
    query: string;
    totalMatches: number;
    matches: Array<{
      documentId: string;
      documentTitle: string;
      source: string;
      chunkIndex: number;
      similarity: number; // dibulatkan 4 desimal
      excerpt: string;
    }>;
  }
  ```

---

### 8.2 `getKonveksiCatalog`

Mengambil daftar katalog terstruktur produk, bahan, metode cetak, diskon, biaya jumbo, dan ringkasan size chart.

- **Part type**: `"tool-getKonveksiCatalog"`
- **Input**:
  ```typescript
  {
    categoryFilter?: string; // mis. "kaos", "kemeja", "jaket"
  }
  ```
- **Output**:
  ```typescript
  {
    brandName: string;
    location: string;
    appliedFilter?: string;
    products: Array<{
      id: ProductId;
      name: string;
      category: string;
      moq: number;
      estimatedWorkDays: string;
      supportsLongSleeve: boolean;
      supportsZipper: boolean;
      fabrics: Array<{
        id: FabricId;
        name: string;
        gsm: string;
        basePrice?: number;
      }>;
      highlights: string[];
    }>;
    fabrics: Array<{
      id: FabricId;
      name: string;
      gsm: string;
      characteristics: string;
      bestFor: string;
    }>;
    printMethods: Array<{
      id: PrintMethodId;
      name: string;
      pricePerUnit: number;
      minRecommendedQty: number;
      description: string;
    }>;
    discountTiers: Array<{
      minQty: number;
      maxQty: number | null;
      discountPercent: number;
      label: string;
    }>;
    jumboSurcharges: {
      XXL: number;
      "3XL": number;
      "4XL": number;
    };
    sizeChartSummary: {
      kaosPolo: string;
      kemejaPdhPdl: string;
      hoodieJaket: string;
    };
  }
  ```

---

### 8.3 `calculateKonveksiQuote`

Menghitung estimasi biaya produksi, diskon kuantitas, tambahan desain/lengan panjang/resleting/saku/ukuran jumbo, DP 50%, dan estimasi hari kerja.

- **Part type**: `"tool-calculateKonveksiQuote"`
- **Input**:
  ```typescript
  {
    productId: ProductId;
    fabricId?: FabricId;
    quantity: number; // int 1..100000
    printMethod?: PrintMethodId;
    extraDesignPoints?: number; // int 0..10 (+Rp 7.500/titik/pcs)
    longSleeve?: boolean;
    zipper?: boolean;
    extraPocketOrReflector?: boolean;
    sizeBreakdown?: {
      S?: number;
      M?: number;
      L?: number;
      XL?: number;
      XXL?: number;
      "3XL"?: number;
      "4XL"?: number;
    };
  }
  ```
- **Output** (`QuoteResult & { formatted }`):
  ```typescript
  {
    productId: ProductId;
    productName: string;
    fabricId: FabricId;
    fabricName: string;
    printMethodId: PrintMethodId;
    printMethodName: string;
    quantity: number;
    moq: number;
    meetsMoq: boolean;
    unitBasePrice: number;
    subtotalBase: number;
    discountPercent: number;
    discountLabel: string;
    discountAmount: number;
    printCostPerUnit: number;
    printTotal: number;
    extraDesignPoints: number;
    extraDesignCostPerPoint: number;
    extraDesignTotal: number;
    longSleeve: boolean;
    longSleeveCostPerUnit: number;
    longSleeveTotal: number;
    zipper: boolean;
    zipperTotal: number;
    extraPocketOrReflector: boolean;
    extraPocketTotal: number;
    jumboCounts: { XXL: number; "3XL": number; "4XL": number };
    jumboSurchargeTotal: number;
    totalPrice: number;
    averageUnitPrice: number;
    dpPercent: number; // 50
    dpAmount: number;
    remainingAmount: number;
    estimatedDaysMin: number;
    estimatedDaysMax: number;
    sizeBreakdownSummary: string;
    warnings: string[];
    formatted: {
      unitBasePrice: string;
      discountAmount: string;
      totalPrice: string;
      averageUnitPrice: string;
      dpAmount: string;
      remainingAmount: string;
      estimatedWorkDays: string;
    };
  }
  ```
- **Penggunaan di FE**: Render kartu rincian biaya (`QuoteBreakdownCard`). Tombol **"Lanjut Pesan Sekarang"** di FE mengirim pesan chat dengan prefix `"Saya setuju dengan estimasi tersebut (...)"` agar langsung lolos guardrail Stage 1.

---

### 8.4 `prepareKonveksiOrder`

Memvalidasi kelengkapan data pemesanan dan menghasilkan template pesan + tautan `https://wa.me/...` jika semua field wajib terisi.

- **Part type**: `"tool-prepareKonveksiOrder"`
- **Input**:
  Semua field opsional: `customerName`, `organization`, `customerWhatsapp`, `productId`, `productName`, `fabricId`, `fabricName`, `color`, `quantity`, `sizeBreakdown`, `sizeBreakdownText`, `printMethodId`, `printMethod`, `designNotes`, `shippingAddress`, `deadlineDate`, `notes`, `estimatedTotal`, `estimatedDp`, `estimatedDays`, `longSleeve`, `zipper`, `extraPocketOrReflector`.
  _(Tool ini otomatis menggabungkan input dengan `orderDraft` yang dikirim FE dan menghitung estimasi otomatis jika `productId` & `quantity` tersedia namun `estimatedTotal` belum ada)._
- **Output**:
  ```typescript
  {
    brandName: string;
    adminWhatsapp: string; // format 62...
    readyToSend: boolean;
    missingFields: string[]; // daftar nama field yang belum lengkap
    orderDraft: KonveksiOrderDraft;
    whatsappMessage: string | null; // terisi jika readyToSend === true
    whatsappUrl: string | null; // terisi jika readyToSend === true
  }
  ```
- **Penggunaan di FE**: Jika `readyToSend === true` dan `whatsappUrl` tersedia, render tombol/kartu **Order ke wa** (`WhatsAppOrderButtonCard`) yang membuka `whatsappUrl` di tab baru dan menyediakan tombol salin pesan.

---

## 9. Referensi Enum & Data Katalog

Sumber kebenaran ada di `src/lib/konveksi/catalog.ts`.

### `ProductId`

- `"kaos-oblong"` — Kaos Oblong / T-Shirt (MOQ 12)
- `"polo-shirt"` — Polo Shirt / Kaos Kerah (MOQ 12)
- `"kemeja-pdh"` — Kemeja PDH / Seragam Kantor (MOQ 12)
- `"kemeja-pdl"` — Kemeja PDL / Lapangan (MOQ 12)
- `"hoodie"` — Hoodie / Sweater Pullover (MOQ 12)
- `"jaket-varsity"` — Jaket Varsity / Coach / Bomber (MOQ 12)
- `"jersey-printing"` — Jersey Olahraga / Esports (MOQ 12)
- `"almamater-wearpack"` — Jas Almamater / Wearpack Safety (MOQ 20)
- `"totebag"` — Totebag / Goodiebag Custom (MOQ 24)

### `FabricId`

`"combed-30s"`, `"combed-24s"`, `"combed-20s"`, `"cotton-bamboo"`, `"lacoste-cvc"`, `"lacoste-cotton"`, `"american-drill"`, `"nagata-drill"`, `"ripstop"`, `"cotton-fleece"`, `"baby-terry"`, `"taslan-balon"`, `"dryfit-milano"`, `"canvas-marsoto"`

### `PrintMethodId`

`"polos"`, `"sablon-rubber"`, `"sablon-dtf"`, `"sablon-plastisol"`, `"sablon-discharge"`, `"bordir-standar"`, `"bordir-timbul"`, `"full-sublim"`

### Skema Diskon & Biaya Tambahan

- **Diskon Kuantitas**: `12–23` (0%), `24–49` (5%), `50–99` (10%), `100–249` (15%), `250+` (20%).
- **Ukuran Jumbo**: `XXL` (+Rp 10.000), `3XL` (+Rp 15.000), `4XL` (+Rp 20.000).
- **Biaya Tambahan Lain**:
  - Titik desain tambahan: `+Rp 7.500` / titik / pcs
  - Resleting (`zipper`): `+Rp 15.000` / pcs (untuk produk yang mendukung)
  - Saku khusus / scotlight (`extraPocketOrReflector`): `+Rp 10.000` / pcs
  - Lengan panjang: `+Rp 10.000` (kaos, polo, jersey) atau `+Rp 12.000` (kemeja PDH/PDL)

---

## 10. Contoh Integrasi Frontend

### Opsi A: Menggunakan `@ai-sdk/react` (Direkomendasikan untuk React / Next.js)

Contoh lengkap tersedia di `src/components/chat/chat-workspace.tsx`. Pola intinya:

```tsx
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart } from "ai";

const transport = new DefaultChatTransport({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ id, messages, body, trigger, messageId }) => {
    const memoryState = readStoredMemoryState();
    const validMessages = filterValidMessagesForWire(messages);

    let wireMessages = validMessages;
    if (memoryState?.lastCompactedMessageId) {
      const idx = validMessages.findIndex(
        (m) => m.id === memoryState.lastCompactedMessageId,
      );
      if (idx !== -1 && idx < validMessages.length - 1) {
        wireMessages = validMessages.slice(idx + 1);
      }
    }

    return {
      body: {
        ...body,
        id,
        trigger,
        messageId,
        messages: wireMessages,
        orderDraft: readStoredOrderDraft(),
        memoryState,
      },
    };
  },
});

const { messages, sendMessage, status, stop, regenerate } = useChat({
  transport,
  onData: (dataPart) => {
    if (dataPart.type === "data-memory" && dataPart.data) {
      writeStoredMemoryState(dataPart.data);
    }
  },
});
```

### Opsi B: Drop-in Component / Embed Iframe / Script Widget

Jika FE hanya ingin memasang widget chat jadi:

1. **Komponen React**: `<FloatingChatWidget />` dari `src/components/chat/floating-chat-widget.tsx` (mendukung props `apiEndpoint`, `healthEndpoint`, `position`, `launcherLabel`, `defaultOpen`, `open`, `onOpenChange`, dll.).
2. **Halaman Embed Iframe**: `/embed` (`src/app/embed/page.tsx`).
3. **Script Tag HTML (Non-React)**:
   ```html
   <script
     src="https://<domain-anda>/widget.js"
     data-title="Ken Konveksi"
     data-label="Tanya AI"
     data-position="bottom-right"
   ></script>
   ```

---

## 11. Catatan Penting untuk FE

1. **Cross-Origin (CORS)**:
   Saat ini `src/app/api/chat/route.ts` dan `src/app/api/health/route.ts` belum menambahkan header CORS (`Access-Control-Allow-Origin`).
   - Jika FE berada di **origin yang sama** (same-origin) atau memakai `/embed` / `public/widget.js`, request berjalan langsung.
   - Jika FE terpisah di **domain/port berbeda** dan memanggil `/api/chat` langsung dari browser, perlu ditambahkan header CORS (plus handler `OPTIONS`) di backend atau memakai reverse proxy di FE.
2. **Tidak Ada Autentikasi / Session Server**:
   Backend bersifat _stateless_ tanpa database session/user. Riwayat chat, `memoryState`, dan `orderDraft` disimpan di sisi klien (`localStorage`).
3. **Batas Waktu Streaming**:
   Endpoint `/api/chat` memiliki `maxDuration = 60` detik. Pastikan HTTP client/reverse proxy di FE tidak memutus koneksi SSE lebih cepat dari 60 detik.
