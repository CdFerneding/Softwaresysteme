use axum::{
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
};
use sha2::{Digest, Sha256};
use std::path::PathBuf;

/// Build a strong ETag from the file content, e.g. `"sha256-<hex>"`
fn etag_for(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize(); // 32 bytes
    // Hex-encode without extra deps
    let mut hex = String::with_capacity(digest.len() * 2);
    for b in digest {
        use core::fmt::Write as _;
        let _ = write!(&mut hex, "{:02x}", b);
    }
    format!("\"sha256-{hex}\"")
}

/// Check If-None-Match against our strong etag. Accept weak matches too (W/"...")
fn if_none_match_matches(headers: &HeaderMap, etag: &str) -> bool {
    let Some(val) = headers.get(header::IF_NONE_MATCH) else { return false; };
    let Ok(s) = val.to_str() else { return false; };

    // "*" matches any current representation (GET/HEAD => 304)
    if s.trim() == "*" {
        return true;
    }

    // The header may have a comma-separated list
    s.split(',')
        .map(|p| p.trim())
        .any(|tag| tag.strip_prefix("W/").unwrap_or(tag) == etag)
}

pub async fn index(headers: HeaderMap) -> impl IntoResponse {
    let index_path = PathBuf::from("dest/static/html/master.html");

    match tokio::fs::read(index_path).await {
        Ok(bytes) => {
            let etag = etag_for(&bytes);

            if if_none_match_matches(&headers, &etag) {
                // Fast revalidation: no body
                return Response::builder()
                    .status(StatusCode::NOT_MODIFIED)
                    .header(header::ETAG, etag)
                    // Revalidate each navigation; the browser may still use a cached 200 + ETag
                    .header(header::CACHE_CONTROL, "no-cache")
                    .body(axum::body::Body::empty())
                    .unwrap();
            }

            Response::builder()
                .status(StatusCode::OK)
                .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
                .header(header::ETAG, HeaderValue::from_str(&etag).unwrap())
                .header(header::CACHE_CONTROL, "no-cache")
                .body(bytes.into())
                .unwrap()
        }
        Err(_) => Response::builder()
            .status(StatusCode::NOT_FOUND)
            .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
            .body("<h1>404 Not Found</h1>".into())
            .unwrap(),
    }
}
