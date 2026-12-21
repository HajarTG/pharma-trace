import { api } from '../../app/api/client.js'

const enc = encodeURIComponent

export const verificationApi = {
  verifyBatch: (batchId, { mock, signal } = {}) => api.get(`/batches/${enc(batchId)}/verify`, { mockExample: mock, signal }),
  getBatch: (batchId, { signal } = {}) => api.get(`/batches/${enc(batchId)}`, { signal }),

  listDocuments: (batchId, { signal } = {}) => api.get(`/batches/${enc(batchId)}/documents`, { signal }),
  uploadDocument(batchId, file, documentType) {
    const form = new FormData()
    form.append('file', file)
    form.append('documentType', documentType)
    return api.upload(`/batches/${enc(batchId)}/documents`, form)
  },
  checkDocument: (batchId, docId, { signal } = {}) => api.get(`/batches/${enc(batchId)}/documents/${enc(docId)}/verify`, { signal }),
  checkLocalCopy(batchId, docId, file) {
    const form = new FormData()
    form.append('file', file)
    return api.upload(`/batches/${enc(batchId)}/documents/${enc(docId)}/verify`, form)
  },
  fetchFile: (batchId, docId) => api.blob(`/batches/${enc(batchId)}/documents/${enc(docId)}/file`),
}
