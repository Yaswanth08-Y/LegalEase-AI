import type {
  AskResponse,
  ChatMessageOut,
  ClauseExplanationResponse,
  ClausesListResponse,
  DocumentDetail,
  DocumentReviewResponse,
  DocumentSummary,
  WorkspaceSessionInfo,
} from "../types/api";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    credentials: "include",
    ...init,
  });

  if (!resp.ok) {
    let detail = `Request failed (${resp.status})`;
    try {
      const payload = (await resp.json()) as { detail?: string };
      if (payload?.detail) {
        detail = payload.detail;
      }
    } catch {
      // ignore non-JSON errors
    }
    throw new ApiError(resp.status, detail);
  }

  if (resp.status === 204) {
    return undefined as T;
  }
  return (await resp.json()) as T;
}

export const api = {
  getSession(): Promise<WorkspaceSessionInfo> {
    return requestJson<WorkspaceSessionInfo>("/api/session");
  },

  listDocuments(): Promise<DocumentSummary[]> {
    return requestJson<DocumentSummary[]>("/api/documents");
  },

  uploadDocument(file: File): Promise<DocumentSummary> {
    const form = new FormData();
    form.append("file", file);
    return requestJson<DocumentSummary>("/api/documents/upload", {
      method: "POST",
      body: form,
    });
  },

  loadSampleDocument(): Promise<DocumentSummary> {
    return requestJson<DocumentSummary>("/api/documents/sample", {
      method: "POST",
    });
  },

  getDocument(documentId: string): Promise<DocumentDetail> {
    return requestJson<DocumentDetail>(`/api/documents/${encodeURIComponent(documentId)}`);
  },

  renameDocument(documentId: string, displayName: string): Promise<DocumentSummary> {
    return requestJson<DocumentSummary>(`/api/documents/${encodeURIComponent(documentId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ display_name: displayName }),
    });
  },

  deleteDocument(documentId: string): Promise<void> {
    return requestJson<void>(`/api/documents/${encodeURIComponent(documentId)}`, {
      method: "DELETE",
    });
  },

  listMessages(documentId: string): Promise<ChatMessageOut[]> {
    return requestJson<ChatMessageOut[]>(
      `/api/documents/${encodeURIComponent(documentId)}/messages`,
    );
  },

  clearMessages(documentId: string): Promise<void> {
    return requestJson<void>(`/api/documents/${encodeURIComponent(documentId)}/messages`, {
      method: "DELETE",
    });
  },

  askQuestion(documentId: string, question: string): Promise<AskResponse> {
    return requestJson<AskResponse>(`/api/documents/${encodeURIComponent(documentId)}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
  },

  listClauses(documentId: string): Promise<ClausesListResponse> {
    return requestJson<ClausesListResponse>(
      `/api/documents/${encodeURIComponent(documentId)}/clauses`,
    );
  },

  explainClause(
    documentId: string,
    payload: { clause_id?: string; custom_text?: string },
    force = false,
  ): Promise<ClauseExplanationResponse> {
    const qs = force ? "?force=true" : "";
    return requestJson<ClauseExplanationResponse>(
      `/api/documents/${encodeURIComponent(documentId)}/clauses/explain${qs}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
  },

  getReview(documentId: string): Promise<DocumentReviewResponse> {
    return requestJson<DocumentReviewResponse>(
      `/api/documents/${encodeURIComponent(documentId)}/review`,
    );
  },

  refreshReview(documentId: string): Promise<DocumentReviewResponse> {
    return requestJson<DocumentReviewResponse>(
      `/api/documents/${encodeURIComponent(documentId)}/review`,
      { method: "POST" },
    );
  },

  reportUrl(documentId: string, format: "pdf" | "html", disposition: "attachment" | "inline"): string {
    return `/api/documents/${encodeURIComponent(documentId)}/report?format=${format}&disposition=${disposition}`;
  },
};
