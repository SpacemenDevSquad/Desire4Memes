from desire4memes.queries.feed import get_recent_memes, get_recent_memes_with_start, get_oldest_memes, get_oldest_memes_with_start, search_memes, SEARCH_MAX_LENGTH
from desire4memes.queries.user import get_user, get_user_memes, email_taken_by_other, change_user_email
from desire4memes.queries.social import (
    set_meme_like, set_comment_like, has_liked_meme, liked_meme_ids, liked_comment_ids,
    get_meme_comments, add_comment, delete_comment, delete_meme,
    set_follow, is_following, get_follower_count,
)
