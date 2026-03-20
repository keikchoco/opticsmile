<?php
require "../app/models/User.php";

var_dump(
  password_verify(
    "password123",
    '$2y$10$9w2N5sQHqYhYx0JXwQJ8R.6y7xMZc2uE2QyP5B7TQm0XbZpF6J1Xa'
  )
);
