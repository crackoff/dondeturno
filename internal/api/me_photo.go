package api

// Profile photo: decode, re-encode as JPEG (metadata dropped), store under a random key in R2 (or the local
// store in development), save users.photo_key, delete the old file.

import (
	"context"
	"database/sql"
	"errors"
	"io"
	"mime/multipart"
	"net/http"

	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/media"
	"dondeturno/internal/store"
)

var (
	errPhotoInvalid  = apperr.BadRequest("photo_invalid", "send one JPEG or PNG image in the multipart field \"photo\"")
	errPhotoTooLarge = apperr.New(http.StatusRequestEntityTooLarge, "photo_too_large", "photo larger than 1 MB")
)

// readPhotoField returns the bytes of the "photo" part (≤ 1 MB).
func readPhotoField(r *multipart.Reader) ([]byte, error) {
	for {
		part, err := r.NextPart()
		if errors.Is(err, io.EOF) {
			return nil, errPhotoInvalid
		}
		if err != nil {
			return nil, photoReadErr(err)
		}
		if part.FormName() != "photo" {
			if _, err := io.Copy(io.Discard, part); err != nil {
				return nil, photoReadErr(err)
			}
			continue
		}
		data, err := media.ReadPhoto(part)
		if err != nil {
			return nil, photoReadErr(err)
		}
		return data, nil
	}
}

func photoReadErr(err error) error {
	var mbe *http.MaxBytesError
	if errors.Is(err, media.ErrTooLarge) || errors.As(err, &mbe) {
		return errPhotoTooLarge
	}
	return errPhotoInvalid
}

// PutMyPhoto: (PUT /me/photo)
func (s *Server) PutMyPhoto(ctx context.Context, req PutMyPhotoRequestObject) (PutMyPhotoResponseObject, error) {
	u := *auth.MustUser(ctx)
	if s.Media == nil {
		return nil, errors.New("media store not configured")
	}
	if req.Body == nil {
		return nil, errPhotoInvalid
	}
	raw, err := readPhotoField(req.Body)
	if err != nil {
		return nil, err
	}
	jpg, err := media.ProcessPhoto(raw)
	if errors.Is(err, media.ErrInvalid) {
		return nil, errPhotoInvalid
	}
	if err != nil {
		return nil, err
	}
	key := media.NewKey("p", ".jpg")
	if err := s.Media.Put(ctx, key, jpg, "image/jpeg"); err != nil {
		return nil, err
	}
	newKey := sql.NullString{String: key, Valid: true}
	if err := s.Q().SetUserPhotoKey(ctx, store.SetUserPhotoKeyParams{PhotoKey: newKey, ID: u.ID}); err != nil {
		s.deletePhoto(key)
		return nil, err
	}
	if u.PhotoKey.Valid && u.PhotoKey.String != "" && u.PhotoKey.String != key {
		s.deletePhoto(u.PhotoKey.String)
	}
	u.PhotoKey = newKey
	me, err := s.BuildMe(ctx, u)
	if err != nil {
		return nil, err
	}
	return PutMyPhoto200JSONResponse(me), nil
}

// DeleteMyPhoto: (DELETE /me/photo)
func (s *Server) DeleteMyPhoto(ctx context.Context, _ DeleteMyPhotoRequestObject) (DeleteMyPhotoResponseObject, error) {
	u := *auth.MustUser(ctx)
	if u.PhotoKey.Valid {
		if err := s.Q().SetUserPhotoKey(ctx, store.SetUserPhotoKeyParams{ID: u.ID}); err != nil {
			return nil, err
		}
		if u.PhotoKey.String != "" {
			s.deletePhoto(u.PhotoKey.String)
		}
		u.PhotoKey = sql.NullString{}
	}
	me, err := s.BuildMe(ctx, u)
	if err != nil {
		return nil, err
	}
	return DeleteMyPhoto200JSONResponse(me), nil
}

// deletePhoto removes an old file; failures only leave an orphan file, so they are logged, not returned.
func (s *Server) deletePhoto(key string) {
	if s.Media == nil {
		return
	}
	if err := s.Media.Delete(context.Background(), key); err != nil && s.Logger != nil {
		s.Logger.Warn("photo delete failed", "key", key, "err", err)
	}
}
