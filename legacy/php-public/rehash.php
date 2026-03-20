<?php
require "../app/config/DB.php";

$db = DB::connect();

$new = password_hash("password123", PASSWORD_DEFAULT);

$db->prepare("UPDATE users SET password=?")->execute([$new]);

echo "All passwords reset to: password123";
