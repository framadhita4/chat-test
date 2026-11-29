import {
  DISCOUNT_TIERS,
  EXTRA_DESIGN_POINT_PRICE,
  EXTRA_POCKET_OR_REFLECTOR_SURCHARGE,
  JUMBO_SURCHARGES,
  KONVEKSI_FABRICS,
  KONVEKSI_PRODUCTS,
  PRINT_METHODS,
  ZIPPER_SURCHARGE,
} from "../konveksi/catalog";

const productIds = Object.keys(KONVEKSI_PRODUCTS);
const fabricIds = Object.keys(KONVEKSI_FABRICS);
const printMethodIds = Object.keys(PRINT_METHODS);

export function getOpenApiSpec(serverUrl = "/") {
  return {
    openapi: "3.0.3",
    info: {
      title: "Ken Konveksi AI Chat Backend API",
      version: "1.0.0",
      description: [
        "Dokumentasi OpenAPI / Swagger untuk Backend AI Chat **Ken Konveksi**.",
        "",
        "Fitur utama backend:",
        "- **Health & Config** (`GET /api/health`): Status konfigurasi OpenAI, vector store RAG (`pinecone` / `local`), dan metadata bisnis.",
        "- **Streaming AI Chat** (`POST /api/chat`): Vercel AI SDK UI Message Stream (`text/event-stream`) dengan Guardrail Gate, Smart Memory Management, RAG (`searchKnowledgeBase`), Kalkulator Estimasi (`calculateKonveksiQuote`), dan Generator Order WhatsApp (`prepareKonveksiOrder`).",
        "",
        `Diskon kuantitas: ${DISCOUNT_TIERS.map((t) => t.label).join(" | ")}.`,
        `Biaya tambahan: Desain ekstra Rp ${EXTRA_DESIGN_POINT_PRICE.toLocaleString("id-ID")}/titik/pcs, Resleting Rp ${ZIPPER_SURCHARGE.toLocaleString("id-ID")}/pcs, Saku/Scotlight Rp ${EXTRA_POCKET_OR_REFLECTOR_SURCHARGE.toLocaleString("id-ID")}/pcs, Ukuran Jumbo XXL (+Rp ${JUMBO_SURCHARGES.XXL.toLocaleString("id-ID")}), 3XL (+Rp ${JUMBO_SURCHARGES["3XL"].toLocaleString("id-ID")}), 4XL (+Rp ${JUMBO_SURCHARGES["4XL"].toLocaleString("id-ID")}).`,
      ].join("\n"),
    },
    servers: [
      {
        url: serverUrl,
        description: "Current server",
      },
    ],
    tags: [
      {
        name: "System",
        description: "Status kesehatan server dan konfigurasi AI/RAG/bisnis",
      },
      {
        name: "Chat",
        description: "Endpoint utama AI Chat streaming (Vercel AI SDK UI Message Stream)",
      },
    ],
    paths: {
      "/api/health": {
        get: {
          tags: ["System"],
          summary: "Cek status konfigurasi backend AI, RAG, dan bisnis konveksi",
          description:
            "Mengembalikan status OpenAI API key, provider vector database aktif (`pinecone` atau `local`), model default, serta info brand dan WhatsApp admin konveksi.",
          operationId: "getHealth",
          responses: {
            "200": {
              description: "Status konfigurasi backend berhasil diambil",
              content: {
                "application/json": {
                  schema: {
                    $ref: "#/components/schemas/HealthResponse",
                  },
                  example: {
                    openaiConfigured: true,
                    pineconeConfigured: false,
                    vectorProvider: "local",
                    pineconeIndex: null,
                    pineconeNamespace: null,
                    defaultChatModel: "gpt-4o-mini",
                    embeddingModel: "text-embedding-3-small",
                    konveksiBrandName: "Ken Konveksi",
                    konveksiCity: "Bandung & Jabodetabek",
                    konveksiWhatsapp: "6281234567890",
                    smartMemoryEnabled: true,
                    guardrailsEnabled: true,
                  },
                },
              },
            },
          },
        },
      },
      "/api/chat": {
        post: {
          tags: ["Chat"],
          summary: "Kirim percakapan ke AI Chat (Streaming SSE)",
          description: [
            "Memproses riwayat pesan (`UIMessage[]`), `orderDraft`, dan `memoryState` melalui Guardrail Gate -> Smart Memory Management -> OpenAI `streamText` + Tool Calls.",
            "",
            "**Catatan Streaming**:",
            "- Respons `200 OK` berupa **Server-Sent Events (`text/event-stream`)** berformat AI SDK UI Message Stream.",
            "- Jika pesan lolos guardrail, server mengirim transient data chunk `type: \"data-memory\"` berisi `ConversationMemory` terbaru untuk disimpan FE.",
            "- Jika pesan ditolak guardrail, server tetap mengembalikan `200 OK` stream berisi pesan penolakan sopan dengan `messageMetadata.guardrailRejected = true`.",
          ].join("\n"),
          operationId: "postChat",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ChatRequest",
                },
                examples: {
                  quoteInquiry: {
                    summary: "Konsultasi estimasi harga konveksi",
                    value: {
                      messages: [
                        {
                          id: "msg-user-1",
                          role: "user",
                          parts: [
                            {
                              type: "text",
                              text: "Hitung estimasi 50 pcs kaos Combed 24s sablon DTF (ada 5 ukuran XXL)",
                            },
                          ],
                        },
                      ],
                      orderDraft: {},
                      memoryState: null,
                    },
                  },
                  orderWithDraft: {
                    summary: "Lanjutan pemesanan dengan orderDraft & memoryState",
                    value: {
                      messages: [
                        {
                          id: "msg-user-2",
                          role: "user",
                          parts: [
                            {
                              type: "text",
                              text: "Nama saya Budi, WA 081234567890, ukuran M: 20, L: 25, XXL: 5, alamat Jl. Merdeka No. 10 Bandung",
                            },
                          ],
                        },
                      ],
                      orderDraft: {
                        productName: "Kaos Oblong / T-Shirt",
                        fabricName: "Cotton Combed 24s",
                        quantity: 50,
                        printMethod: "Sablon DTF Full Color (1 Sisi)",
                        estimatedTotal: 3150000,
                        estimatedDp: 1575000,
                        estimatedDays: "7–10 hari kerja",
                      },
                      memoryState: {
                        summary: "Pelanggan menanyakan estimasi 50 pcs kaos Combed 24s sablon DTF.",
                        compactedMessageCount: 2,
                        lastCompactedMessageId: "msg-assistant-1",
                        compactedOriginalTokens: 180,
                        keyFacts: [
                          "Estimasi terakhir: 50 pcs Kaos Oblong / T-Shirt (Cotton Combed 24s), Sablon DTF Full Color (1 Sisi) = Rp 3.150.000 (DP Rp 1.575.000)",
                        ],
                        stats: {
                          originalEstimatedTokens: 180,
                          optimizedEstimatedTokens: 95,
                          savedTokens: 85,
                          compactedTurns: 1,
                          recentMessagesKept: 2,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description:
                "AI SDK UI Message Stream (SSE). Mengalirkan chunk text, reasoning, tool calls/outputs (`searchKnowledgeBase`, `getKonveksiCatalog`, `calculateKonveksiQuote`, `prepareKonveksiOrder`), dan transient chunk `data-memory`.",
              headers: {
                "x-vercel-ai-ui-message-stream": {
                  description: "Versi protokol AI SDK UI Message Stream (`v1`)",
                  schema: {
                    type: "string",
                    example: "v1",
                  },
                },
              },
              content: {
                "text/event-stream": {
                  schema: {
                    type: "string",
                    description:
                      "Stream SSE JSON chunks sesuai protokol Vercel AI SDK UI Message Stream.",
                  },
                  examples: {
                    streamEvents: {
                      summary: "Contoh event SSE pada stream normal",
                      value: [
                        'data: {"type":"data-memory","data":{"summary":"","compactedMessageCount":0,"lastCompactedMessageId":null,"compactedOriginalTokens":0,"keyFacts":[],"stats":{"originalEstimatedTokens":24,"optimizedEstimatedTokens":24,"savedTokens":0,"compactedTurns":0,"recentMessagesKept":1}},"transient":true}',
                        "",
                        'data: {"type":"start"}',
                        "",
                        'data: {"type":"text-start","id":"txt-1"}',
                        "",
                        'data: {"type":"text-delta","id":"txt-1","delta":"Berikut estimasi biaya untuk 50 pcs kaos Combed 24s..."}',
                        "",
                        'data: {"type":"text-end","id":"txt-1"}',
                        "",
                        'data: {"type":"finish","finishReason":"stop"}',
                        "",
                      ].join("\n"),
                    },
                  },
                },
              },
            },
            "400": {
              description: "Payload JSON tidak valid atau `messages` kosong",
              content: {
                "application/json": {
                  schema: {
                    $ref: "#/components/schemas/ErrorResponse",
                  },
                  examples: {
                    invalidJson: {
                      summary: "JSON tidak valid",
                      value: { error: "Payload JSON tidak valid." },
                    },
                    emptyMessages: {
                      summary: "Messages kosong",
                      value: {
                        error:
                          "Field `messages` harus berupa array yang tidak kosong.",
                      },
                    },
                  },
                },
              },
            },
            "500": {
              description: "OPENAI_API_KEY belum dikonfigurasi di server",
              content: {
                "application/json": {
                  schema: {
                    $ref: "#/components/schemas/ErrorResponse",
                  },
                  example: {
                    error:
                      "OPENAI_API_KEY belum dikonfigurasi. Salin .env.example ke .env.local lalu isi OPENAI_API_KEY Anda.",
                  },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        HealthResponse: {
          type: "object",
          required: [
            "openaiConfigured",
            "pineconeConfigured",
            "vectorProvider",
            "pineconeIndex",
            "pineconeNamespace",
            "defaultChatModel",
            "embeddingModel",
            "konveksiBrandName",
            "konveksiCity",
            "konveksiWhatsapp",
            "smartMemoryEnabled",
            "guardrailsEnabled",
          ],
          properties: {
            openaiConfigured: { type: "boolean" },
            pineconeConfigured: { type: "boolean" },
            vectorProvider: {
              type: "string",
              enum: ["pinecone", "local"],
            },
            pineconeIndex: { type: "string", nullable: true },
            pineconeNamespace: { type: "string", nullable: true },
            defaultChatModel: { type: "string", example: "gpt-4o-mini" },
            embeddingModel: {
              type: "string",
              example: "text-embedding-3-small",
            },
            konveksiBrandName: { type: "string", example: "Ken Konveksi" },
            konveksiCity: {
              type: "string",
              example: "Bandung & Jabodetabek",
            },
            konveksiWhatsapp: { type: "string", example: "6281234567890" },
            smartMemoryEnabled: { type: "boolean" },
            guardrailsEnabled: { type: "boolean" },
          },
        },
        ErrorResponse: {
          type: "object",
          required: ["error"],
          properties: {
            error: { type: "string" },
          },
        },
        ChatRequest: {
          type: "object",
          required: ["messages"],
          properties: {
            messages: {
              type: "array",
              minItems: 1,
              items: {
                $ref: "#/components/schemas/UIMessage",
              },
              description:
                "Riwayat pesan format Vercel AI SDK UIMessage. Disarankan memfilter pesan yang ditolak guardrail dan melakukan slicing berdasarkan `memoryState.lastCompactedMessageId`.",
            },
            orderDraft: {
              $ref: "#/components/schemas/KonveksiOrderDraft",
              description:
                "Draft pesanan yang disimpan di client (mis. localStorage) agar AI tidak menanyakan ulang field yang sudah terisi.",
            },
            memoryState: {
              $ref: "#/components/schemas/ConversationMemory",
              nullable: true,
              description:
                "State Smart Memory terakhir yang diterima dari transient stream chunk `data-memory`.",
            },
            id: {
              type: "string",
              description: "Opsional: ID chat dari DefaultChatTransport.",
            },
            trigger: {
              type: "string",
              description:
                "Opsional: trigger pengiriman dari DefaultChatTransport (mis. `submit-message` / `regenerate-message`).",
            },
            messageId: {
              type: "string",
              description: "Opsional: ID pesan yang memicu request.",
            },
          },
        },
        UIMessage: {
          type: "object",
          required: ["id", "role", "parts"],
          properties: {
            id: { type: "string" },
            role: {
              type: "string",
              enum: ["user", "assistant", "system"],
            },
            metadata: {
              $ref: "#/components/schemas/GuardrailMessageMetadata",
            },
            parts: {
              type: "array",
              items: {
                $ref: "#/components/schemas/UIMessagePart",
              },
            },
          },
        },
        GuardrailMessageMetadata: {
          type: "object",
          properties: {
            guardrailRejected: { type: "boolean" },
            guardrailCategory: {
              type: "string",
              enum: [
                "konveksi_inquiry",
                "order_data",
                "greeting_or_closing",
                "off_topic",
                "prompt_injection",
                "spam_or_gibberish",
              ],
            },
            guardrailReason: { type: "string" },
          },
        },
        UIMessagePart: {
          type: "object",
          required: ["type"],
          description:
            "Part dalam UIMessage (text, reasoning, source-url, source-document, atau tool-<toolName>).",
          properties: {
            type: {
              type: "string",
              example: "text",
            },
            text: { type: "string" },
            state: {
              type: "string",
              enum: [
                "streaming",
                "done",
                "input-streaming",
                "input-available",
                "output-available",
                "output-error",
              ],
            },
            toolCallId: { type: "string" },
            input: { type: "object", additionalProperties: true },
            output: { type: "object", additionalProperties: true },
            errorText: { type: "string" },
          },
        },
        MemoryStats: {
          type: "object",
          properties: {
            originalEstimatedTokens: { type: "integer" },
            optimizedEstimatedTokens: { type: "integer" },
            savedTokens: { type: "integer" },
            compactedTurns: { type: "integer" },
            recentMessagesKept: { type: "integer" },
          },
        },
        ConversationMemory: {
          type: "object",
          properties: {
            summary: { type: "string" },
            compactedMessageCount: { type: "integer" },
            lastCompactedMessageId: { type: "string", nullable: true },
            compactedOriginalTokens: { type: "integer" },
            keyFacts: {
              type: "array",
              items: { type: "string" },
            },
            stats: {
              $ref: "#/components/schemas/MemoryStats",
            },
          },
        },
        KonveksiOrderDraft: {
          type: "object",
          properties: {
            orderCode: { type: "string" },
            customerName: { type: "string" },
            organization: { type: "string" },
            customerWhatsapp: { type: "string" },
            productName: { type: "string" },
            fabricName: { type: "string" },
            color: { type: "string" },
            quantity: { type: "integer", minimum: 1 },
            sizeBreakdownText: { type: "string" },
            printMethod: { type: "string" },
            designNotes: { type: "string" },
            shippingAddress: { type: "string" },
            deadlineDate: { type: "string" },
            notes: { type: "string" },
            estimatedTotal: { type: "number" },
            estimatedDp: { type: "number" },
            estimatedDays: { type: "string" },
          },
        },
        ProductId: {
          type: "string",
          enum: productIds,
        },
        FabricId: {
          type: "string",
          enum: fabricIds,
        },
        PrintMethodId: {
          type: "string",
          enum: printMethodIds,
        },
        SizeBreakdown: {
          type: "object",
          properties: {
            S: { type: "integer", minimum: 0 },
            M: { type: "integer", minimum: 0 },
            L: { type: "integer", minimum: 0 },
            XL: { type: "integer", minimum: 0 },
            XXL: { type: "integer", minimum: 0 },
            "3XL": { type: "integer", minimum: 0 },
            "4XL": { type: "integer", minimum: 0 },
          },
        },
        QuoteInput: {
          type: "object",
          required: ["productId", "quantity"],
          properties: {
            productId: { $ref: "#/components/schemas/ProductId" },
            fabricId: { $ref: "#/components/schemas/FabricId" },
            quantity: { type: "integer", minimum: 1, maximum: 100000 },
            printMethod: { $ref: "#/components/schemas/PrintMethodId" },
            extraDesignPoints: { type: "integer", minimum: 0, maximum: 10 },
            longSleeve: { type: "boolean" },
            zipper: { type: "boolean" },
            extraPocketOrReflector: { type: "boolean" },
            sizeBreakdown: { $ref: "#/components/schemas/SizeBreakdown" },
          },
        },
        QuoteOutput: {
          type: "object",
          properties: {
            productId: { $ref: "#/components/schemas/ProductId" },
            productName: { type: "string" },
            fabricId: { $ref: "#/components/schemas/FabricId" },
            fabricName: { type: "string" },
            printMethodId: { $ref: "#/components/schemas/PrintMethodId" },
            printMethodName: { type: "string" },
            quantity: { type: "integer" },
            moq: { type: "integer" },
            meetsMoq: { type: "boolean" },
            unitBasePrice: { type: "number" },
            subtotalBase: { type: "number" },
            discountPercent: { type: "number" },
            discountLabel: { type: "string" },
            discountAmount: { type: "number" },
            printCostPerUnit: { type: "number" },
            printTotal: { type: "number" },
            extraDesignPoints: { type: "integer" },
            extraDesignCostPerPoint: { type: "number" },
            extraDesignTotal: { type: "number" },
            longSleeve: { type: "boolean" },
            longSleeveCostPerUnit: { type: "number" },
            longSleeveTotal: { type: "number" },
            zipper: { type: "boolean" },
            zipperTotal: { type: "number" },
            extraPocketOrReflector: { type: "boolean" },
            extraPocketTotal: { type: "number" },
            jumboCounts: {
              type: "object",
              properties: {
                XXL: { type: "integer" },
                "3XL": { type: "integer" },
                "4XL": { type: "integer" },
              },
            },
            jumboSurchargeTotal: { type: "number" },
            totalPrice: { type: "number" },
            averageUnitPrice: { type: "number" },
            dpPercent: { type: "number", example: 50 },
            dpAmount: { type: "number" },
            remainingAmount: { type: "number" },
            estimatedDaysMin: { type: "integer" },
            estimatedDaysMax: { type: "integer" },
            sizeBreakdownSummary: { type: "string" },
            warnings: {
              type: "array",
              items: { type: "string" },
            },
            formatted: {
              type: "object",
              properties: {
                unitBasePrice: { type: "string" },
                discountAmount: { type: "string" },
                totalPrice: { type: "string" },
                averageUnitPrice: { type: "string" },
                dpAmount: { type: "string" },
                remainingAmount: { type: "string" },
                estimatedWorkDays: { type: "string" },
              },
            },
          },
        },
        PrepareOrderOutput: {
          type: "object",
          properties: {
            brandName: { type: "string" },
            adminWhatsapp: { type: "string" },
            readyToSend: { type: "boolean" },
            missingFields: {
              type: "array",
              items: { type: "string" },
            },
            orderDraft: { $ref: "#/components/schemas/KonveksiOrderDraft" },
            whatsappMessage: { type: "string", nullable: true },
            whatsappUrl: { type: "string", nullable: true },
          },
        },
        SearchKnowledgeBaseOutput: {
          type: "object",
          properties: {
            query: { type: "string" },
            totalMatches: { type: "integer" },
            matches: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  documentId: { type: "string" },
                  documentTitle: { type: "string" },
                  source: { type: "string" },
                  chunkIndex: { type: "integer" },
                  similarity: { type: "number" },
                  excerpt: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
  };
}
