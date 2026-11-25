async function request(path, options) {
    const response = await fetch(path, {
        ...options,
        headers: {
            ...(options && options.headers),
            ...(options && options.body ? { 'Content-Type': 'application/json' } : {}),
            ...(options && options.method && options.method !== 'GET' ? { 'X-Merimarzi-Action': '1' } : {})
        }
    });
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
        throw new Error(
            'The posts API returned HTML instead of JSON. Check PHP API deployment, database configuration, and the /api/.htaccess rewrite rules.'
        );
    }

    const result = await response.json();
    if (!response.ok) {
        throw new Error(result.error || `Request failed (${response.status}).`);
    }
    return result;
}

export async function readPosts() {
    const result = await request('/api/posts');
    return result.posts;
}

export async function createPost(post) {
    return request('/api/posts', {
        method: 'POST',
        body: JSON.stringify(post)
    });
}

export async function deletePost(id) {
    return request(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function makeText(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
}

export async function authStatus() { return request('/api/auth/status'); }
export async function login(password) { return request('/api/auth/login', {method: 'POST', body: JSON.stringify({password})}); }
export async function logout() { return request('/api/auth/logout', {method: 'POST'}); }
