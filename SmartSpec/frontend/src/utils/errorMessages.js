/**
 * Utility functions for translating backend error messages to user-friendly messages
 */

/**
 * API Key Error Types từ backend
 */
export const API_KEY_ERROR_TYPES = {
  QUOTA_EXCEEDED: 'QUOTA_EXCEEDED',
  RATE_LIMIT: 'RATE_LIMIT',
  INVALID_KEY: 'INVALID_KEY',
  UNAUTHORIZED: 'UNAUTHORIZED',
  RESOURCE_EXHAUSTED: 'RESOURCE_EXHAUSTED',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  BILLING_ISSUE: 'BILLING_ISSUE',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  UNKNOWN: 'UNKNOWN'
}

/**
 * Translates technical error messages to user-friendly messages
 * @param {string} errorMessage - The error message from backend
 * @returns {string} - User-friendly error message
 */
export function translateErrorMessage(errorMessage) {
  if (!errorMessage) {
    return 'Đã có lỗi không mong muốn. Vui lòng thử lại.'
  }

  const message = String(errorMessage).toLowerCase()
  if (/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(message)) return String(errorMessage)

  // API Key errors - prioritize handling first
  if (message.includes('all gemini api keys failed') || message.includes('api keys failed')) {
    return 'Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau.'
  }
  if (message.includes('googlegenerativeai error') || message.includes('404 not found')) {
    return 'Dịch vụ AI không khả dụng. Vui lòng thử lại sau hoặc liên hệ quản trị viên.'
  }

  // ✅ LLM Generation errors - check BEFORE generic "invalid" check
  if (message.includes('failed to generate') && (message.includes('gemini') || message.includes('ai') || message.includes('diagram'))) {
    return 'AI chưa tạo được nội dung yêu cầu. Vui lòng thử lại sau.'
  }
  if (message.includes('invalid') && (message.includes('gemini') || message.includes('ai response') || message.includes('diagram json'))) {
    return 'AI trả về dữ liệu không hợp lệ. Vui lòng thử lại sau.'
  }
  if (message.includes('empty response') && (message.includes('gemini') || message.includes('ai'))) {
    return 'AI không trả về nội dung. Vui lòng thử lại sau.'
  }
  if (message.includes('failed to parse ai response') || message.includes('failed to parse json')) {
    return 'AI trả về dữ liệu sai định dạng. Vui lòng thử lại sau.'
  }
  if (message.includes('no nodes') && message.includes('generated')) {
    return 'AI chưa tạo được nội dung sơ đồ. Vui lòng thử lại sau.'
  }

  if (message.includes('quota') && (message.includes('exceeded') || message.includes('hết'))) {
    return 'Dịch vụ AI đã hết hạn mức. Vui lòng thử lại sau hoặc liên hệ quản trị viên.'
  }
  if (message.includes('rate limit') || message.includes('giới hạn số lượng request')) {
    return 'Đang có quá nhiều yêu cầu tới AI. Vui lòng thử lại sau vài phút.'
  }
  if (message.includes('invalid api key') || message.includes('không hợp lệ')) {
    return 'Khoá kết nối dịch vụ AI không hợp lệ. Vui lòng liên hệ quản trị viên.'
  }
  if (message.includes('resource exhausted') || message.includes('hết tài nguyên')) {
    return 'Dịch vụ AI đã hết tài nguyên. Vui lòng thử lại sau hoặc liên hệ quản trị viên.'
  }
  if (message.includes('permission') || message.includes('không có quyền')) {
    return 'Dịch vụ AI không có quyền thực hiện thao tác này.'
  }
  if (message.includes('billing') || message.includes('thanh toán')) {
    return 'Dịch vụ AI đang gặp vấn đề thanh toán. Vui lòng liên hệ quản trị viên.'
  }
  if (message.includes('unavailable') || message.includes('không khả dụng')) {
    return 'Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau.'
  }
  // Chunk errors - format more friendly
  if (message.includes('all database schema generation chunks failed') || message.includes('all chunks failed')) {
    return 'Chưa sinh được lược đồ cơ sở dữ liệu. Vui lòng thử lại sau.'
  }
  if (message.includes('chunk') && message.includes('failed')) {
    return 'Một số phần khi sinh cơ sở dữ liệu bị lỗi. Vui lòng thử lại.'
  }

  // Database errors
  if (message.includes('duplicate') || message.includes('already exists')) {
    return 'Mục này đã tồn tại. Vui lòng dùng tên hoặc mã khác.'
  }
  if (message.includes('not found')) {
    return 'Không tìm thấy mục yêu cầu. Có thể nó đã bị xoá hoặc di chuyển.'
  }
  // ✅ Generic "invalid" check - only after LLM-specific checks
  if (message.includes('validation') || (message.includes('invalid') && !message.includes('api key'))) {
    return 'Vui lòng kiểm tra dữ liệu nhập: có trường bị thiếu hoặc không hợp lệ.'
  }
  if (message.includes('unauthorized') || message.includes('forbidden')) {
    return 'Bạn không có quyền thực hiện thao tác này.'
  }
  if (message.includes('network') || message.includes('timeout')) {
    return 'Mất kết nối. Vui lòng kiểm tra mạng và thử lại.'
  }
  if (message.includes('server error') || message.includes('internal server')) {
    return 'Máy chủ gặp lỗi. Vui lòng thử lại sau, nếu vẫn lỗi hãy liên hệ quản trị viên.'
  }

  // Specific business logic errors
  if (message.includes('primary key')) {
    return 'Đã có bản ghi với mã này. Vui lòng dùng giá trị khác.'
  }
  if (message.includes('foreign key')) {
    return 'Mục này đang được mục khác tham chiếu nên không thể xoá hoặc sửa.'
  }
  if (message.includes('composite')) {
    return 'Tổ hợp giá trị này đã tồn tại. Vui lòng dùng giá trị khác.'
  }
  if (message.includes('nullable')) {
    return 'Trường này bắt buộc, không được để trống.'
  }

  // If no specific translation found, return a sanitized version
  // Remove technical details but keep the core message if it's user-friendly
  if (message.length > 100) {
    return 'Có lỗi khi xử lý yêu cầu. Vui lòng thử lại hoặc liên hệ quản trị viên.'
  }

  // Capitalize first letter and return
  return errorMessage.charAt(0).toUpperCase() + errorMessage.slice(1)
}

/**
 * Extracts user-friendly error message from error object
 * @param {Error|Object} error - The error object
 * @returns {string} - User-friendly error message
 */
export function extractErrorMessage(error) {
  if (!error) {
    return 'Đã có lỗi không mong muốn. Vui lòng thử lại.'
  }

  // Kiểm tra xem có phải lỗi API key không (từ backend response)
  const responseData = error.response?.data
  if (responseData?.errorType === 'API_KEY_ERROR' || responseData?.errorCode) {
    // Backend đã trả về message thân thiện, sử dụng trực tiếp
    if (responseData.message) {
      return responseData.message
    }

    // Nếu không có message, dịch theo errorCode
    const errorCode = responseData.errorCode || responseData.error
    return getApiKeyErrorMessage(errorCode)
  }

  // Try to get message from different possible locations
  let message =
    error.response?.data?.message ||
    error.response?.data?.error ||
    error.message ||
    error.toString()

  // If message is an object, try to extract meaningful text
  if (typeof message === 'object') {
    if (message.message) {
      message = message.message
    } else if (message.error) {
      message = message.error
    } else {
      message = 'Đã có lỗi không mong muốn. Vui lòng thử lại.'
    }
  }

  return translateErrorMessage(message)
}

/**
 * Lấy message lỗi API key theo error code
 * @param {string} errorCode - Error code từ backend
 * @returns {string} - User-friendly error message
 */
export function getApiKeyErrorMessage(errorCode) {
  if (!errorCode) {
    return 'Dịch vụ AI gặp lỗi. Vui lòng thử lại hoặc liên hệ quản trị viên.'
  }

  const errorMessages = {
    [API_KEY_ERROR_TYPES.QUOTA_EXCEEDED]: 'Dịch vụ AI đã hết hạn mức. Vui lòng thử lại sau hoặc liên hệ quản trị viên.',
    [API_KEY_ERROR_TYPES.RATE_LIMIT]: 'Đang có quá nhiều yêu cầu tới AI. Vui lòng thử lại sau vài phút.',
    [API_KEY_ERROR_TYPES.INVALID_KEY]: 'Khoá kết nối dịch vụ AI không hợp lệ. Vui lòng liên hệ quản trị viên.',
    [API_KEY_ERROR_TYPES.UNAUTHORIZED]: 'Dịch vụ AI không có quyền truy cập. Vui lòng liên hệ quản trị viên.',
    [API_KEY_ERROR_TYPES.RESOURCE_EXHAUSTED]: 'Dịch vụ AI đã hết tài nguyên. Vui lòng thử lại sau hoặc liên hệ quản trị viên.',
    [API_KEY_ERROR_TYPES.PERMISSION_DENIED]: 'Dịch vụ AI không có quyền thực hiện thao tác này.',
    [API_KEY_ERROR_TYPES.BILLING_ISSUE]: 'Dịch vụ AI đang gặp vấn đề thanh toán. Vui lòng liên hệ quản trị viên.',
    [API_KEY_ERROR_TYPES.SERVICE_UNAVAILABLE]: 'Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau.',
    [API_KEY_ERROR_TYPES.UNKNOWN]: 'Dịch vụ AI gặp lỗi không xác định. Vui lòng thử lại hoặc liên hệ quản trị viên.'
  }

  return errorMessages[errorCode] || errorMessages[API_KEY_ERROR_TYPES.UNKNOWN]
}

/**
 * Formats error for display in toast/notification
 * @param {Error|Object} error - The error object
 * @param {string} defaultMessage - Default message if error cannot be extracted
 * @returns {string} - Formatted error message
 */
export function formatErrorForDisplay(error, defaultMessage = 'Đã có lỗi xảy ra') {
  if (!error) {
    return defaultMessage
  }

  const message = extractErrorMessage(error)
  return message || defaultMessage
}

/**
 * Kiểm tra xem lỗi có phải là lỗi API key không
 * @param {Error|Object} error - The error object
 * @returns {boolean} - True nếu là lỗi API key
 */
export function isApiKeyError(error) {
  if (!error) return false

  const responseData = error.response?.data
  return responseData?.errorType === 'API_KEY_ERROR' ||
    (responseData?.errorCode && Object.values(API_KEY_ERROR_TYPES).includes(responseData.errorCode))
}

/**
 * Kiểm tra xem lỗi có thể retry được không
 * @param {Error|Object} error - The error object
 * @returns {boolean} - True nếu có thể retry
 */
export function isRetryableError(error) {
  if (!error) return false

  const responseData = error.response?.data
  if (responseData?.retryable !== undefined) {
    return responseData.retryable
  }

  // Mặc định: rate limit và service unavailable có thể retry
  const errorCode = responseData?.errorCode
  return errorCode === API_KEY_ERROR_TYPES.RATE_LIMIT ||
    errorCode === API_KEY_ERROR_TYPES.SERVICE_UNAVAILABLE
}


