export const ALLOWED_EXTENSIONS = ['.stl', '.3mf', '.obj', '.gcode'];
export const MAX_FILE_SIZE_BYTES = 250 * 1024 * 1024; // 250 MB

export function isUniversityEmail(email, allowedDomain = 'utexas.edu') {
  if (typeof email !== 'string') return false;
  const cleaned = email.trim().toLowerCase();
  const suffix = `@${allowedDomain.toLowerCase()}`;
  return cleaned.endsWith(suffix) && cleaned.length > suffix.length;
}

export function validatePrintFile(file) {
  if (!file) {
    return { valid: false, error: 'Please select a 3D model file.' };
  }
  const name = (file.name || '').toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext));
  if (!hasAllowedExt) {
    return {
      valid: false,
      error: `Unsupported file type. Allowed formats: ${ALLOWED_EXTENSIONS.join(', ')}.`,
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'The selected file is empty.' };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return { valid: false, error: 'File exceeds the 250 MB upload limit.' };
  }
  return { valid: true, error: null };
}

export function sanitizeFilename(name) {
  return (name || 'model.stl').replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
